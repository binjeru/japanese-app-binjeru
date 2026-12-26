"use strict";
// Oberfläche: Navigation und Ansichten (Heute, Bibliothek, Merkliste, Wortschatz-Check, Lernkartei, Profil)

// ---------- Navigation ----------
const TAB_OF = { player: "library", check: "library", kana: "profile", top: "profile", reading: "deck", listen: "deck" };
const RENDER = {};
let currentView = "today";

function showView(name) {
  if (name !== "player") Player.pause();
  if (name !== "shadow" && Shadow.playing) Shadow.stop();   // Shadowing läuft nur in seiner Ansicht
  WordSheet.close();
  currentView = name;
  $$(".view").forEach(v => v.classList.toggle("active", v.id === `view-${name}`));
  const tab = TAB_OF[name] || name;
  $$("#tabs button").forEach(b => b.classList.toggle("active", b.dataset.view === tab));
  if (RENDER[name]) RENDER[name]();
  window.scrollTo(0, 0);
}
$("#tabs").addEventListener("click", e => {
  const b = e.target.closest("button[data-view]");
  if (b) showView(b.dataset.view);
});
// Allgemeine Sprungziele in allen Ansichten
document.addEventListener("click", e => {
  const go = e.target.closest("[data-goto]");
  if (go) { showView(go.dataset.goto); return; }
  if (e.target.closest("[data-goto-session]")) { showView("deck"); Deck.start("due"); return; }
  const fi = e.target.closest("[data-fund-item]");
  if (fi) { e.preventDefault(); Fund.showItem(fi.dataset.fundItem); showView("fund"); return; }
  const open = e.target.closest("[data-open-story]");
  if (open) Player.open(open.dataset.openStory, open.dataset.pos != null ? Number(open.dataset.pos) : undefined);
});

const wordHtml = (vid, furigana = true) => furiganaHtml(Content.display(vid), Content.reading(vid));
// Stern zum Markieren eines Satzes als Favorit (für das Shadowing); wirkt überall gleich
const favBtn = (sid, label = false) => {
  const on = Store.isFav(sid);
  return `<button class="fav-btn ${on ? "on" : ""}" data-fav="${escapeHtml(sid)}" aria-pressed="${on}" title="${on ? "Aus den Favoriten entfernen" : "Als Favorit markieren (fürs Shadowing)"}">${on ? "★" : "☆"}${label ? ` <span>${on ? "Favorit" : "Als Favorit"}</span>` : ""}</button>`;
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-fav]");
  if (!b) return;
  e.preventDefault();
  const on = Store.toggleFav(b.dataset.fav);
  // alle Sterne desselben Satzes auf der Seite nachziehen
  $$(`[data-fav="${CSS.escape(b.dataset.fav)}"]`).forEach(x => {
    x.classList.toggle("on", on);
    x.setAttribute("aria-pressed", on);
    x.title = on ? "Aus den Favoriten entfernen" : "Als Favorit markieren (fürs Shadowing)";
    x.innerHTML = `${on ? "★" : "☆"}${x.querySelector("span") ? ` <span>${on ? "Favorit" : "Als Favorit"}</span>` : ""}`;
  });
  toast(on ? "★ Als Favorit markiert – beim Shadowing unter „Favoriten“" : "Aus den Favoriten entfernt");
});
// Platz in der Häufigkeitsrangliste der lernbaren Wörter – dieselbe Nummer wie in der Übersicht „Top 2000“
const rankBadge = vid => {
  const r = Content.rank(vid);
  if (!r) return "";
  const top = r <= 2000;
  return ` <span class="rank ${top ? "top" : ""}" title="Platz ${r.toLocaleString("de-CH")} der häufigsten Wörter des Japanischen (Leeds-Korpus, ohne Partikel)${top ? " – gehört zu den Top 2000" : ""}">#${r.toLocaleString("de-CH")}${top ? " · Top 2000" : ""}</span>`;
};
const storyTitle = id => { const s = Content.story(id); return s ? s.titleJp : ""; };

// Wandteppich: Bild der Geschichte, von unten nach oben „gewebt“ – so weit, wie du ihre Wörter kennst
// (Anteil wie bei der Wortabdeckung). Ohne eigenes Bild: Wellenmuster (青海波) mit dem Kachel-Kanji.
// seal: 完-Stempel bei fertig gewebtem Teppich (Spielkacheln zeigen ihn ohne)
function tapestry(m, pct, size = "", seal = true) {
  const fill = Math.max(0, Math.min(100, pct || 0));
  const hue = [...m.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const art = m.art
    ? `<img src="${m.art.src}" alt="" loading="lazy" style="object-position:${m.art.pos || "50% 50%"}">`
    : `<div class="tp-pattern" style="--hue:${hue}"><span class="jp">${escapeHtml(m.icon || "話")}</span></div>`;
  const title = `${pct == null ? "" : `Gewebt: ${fill} % – so viele Wörter der Geschichte sitzen (als bekannt markiert oder ab Fach 4).`}${m.art ? `\nBild: ${m.art.credit}` : ""}`;
  return `<div class="tapestry ${size} ${fill >= 100 ? "done" : ""}" style="--fill:${fill}%" title="${escapeHtml(title)}">
      <div class="tp-cloth"><div class="tp-ghost">${art}</div><div class="tp-woven">${art}</div></div>
      ${fill >= 100 && seal ? `<span class="tp-seal jp" aria-label="fertig gewebt">完</span>` : ""}
    </div>`;
}
function fmtDue(t) {
  const now = Date.now();
  if (t <= now) return "jetzt";
  const days = Math.round((Scheduler.dayStart(t) - Scheduler.dayStart(now)) / Scheduler.DAY);
  if (days === 0) return `heute, ${new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
  if (days === 1) return "morgen";
  return `in ${days} Tagen`;
}
const estMinutes = story => Math.max(1, Math.round(story.flat.reduce((n, s) => n + s.text.length, 0) * 0.28 / 60));

// Vorschau der nächsten 7 Tage (Wörter und Kanji): fällige Karten pro Tag, morgen hervorgehoben
function forecastHtml(counts, openToday, now = Date.now()) {
  const max = Math.max(...counts, 1), limit = Scheduler.MAX_REVIEWS_PER_DAY;
  const day = i => new Date(Scheduler.inDays(now, i + 1));
  return `
    <div class="panel forecast">
      <div class="forecast-head"><h3>Nächste Tage</h3><span class="hint">morgen <b>${counts[0]}</b> fällig</span></div>
      <div class="forecast-days">${counts.map((n, i) => `
        <div class="fc-day ${i ? "" : "fc-next"}" title="${day(i).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" })}: ${n} fällig">
          <b>${n}</b>
          <div class="fc-track"><span style="height:${Math.round((n / max) * 100)}%"></span></div>
          <small>${i ? day(i).toLocaleDateString("de-CH", { weekday: "short" }).replace(".", "") : "morgen"}</small>
        </div>`).join("")}</div>
      <p class="hint">Nach heutigem Stand. Jede neue Karte kommt morgen dazu.${openToday ? ` Noch ohne die ${openToday} offenen von heute.` : ""}${counts.some(n => n > limit) ? ` Abgefragt werden ${limit} pro Tag, der Rest am Folgetag (oder freiwillig in einer Zusatzrunde).` : ""}</p>
    </div>`;
}

// ---------- Heute ----------
RENDER.today = () => {
  const now = Date.now();
  const story = Content.story(Store.db.currentStoryId) || Content.story(Content.catalog[0].id);
  if (!story) { Content.load(Content.catalog[0].id).then(() => currentView === "today" && RENDER.today()); return; }
  const prog = Store.progress(story.id);
  const due = Store.dueQueue(now).length;
  const gate = due === 0;
  const allowance = gate ? Store.newAllowance(now) : 0;
  const practiceN = Store.practiceCards(now).length;
  const kanjiDue = Heisig.dueQueue(now).length;
  const tomorrow = Store.forecast(now)[0], kanjiTomorrow = Heisig.forecast(now)[0];
  const savedN = Store.db.saved.length;
  const started = prog.position > 0;
  const recent = [
    ...Store.db.saved.map(s => ({ vid: s.vocabId, t: s.savedAt, label: "Merkliste" })),
    ...Store.db.cards.map(c => ({ vid: c.vocabId, t: c.lastReviewedAt || c.activatedAt, label: `Fach ${Scheduler.boxOf(c)}` })),
  ].sort((a, b) => b.t - a.t).slice(0, 8).filter(r => DICT[r.vid]);
  // Wörter aus noch nicht geladenen Geschichten: Geschichten laden und neu zeichnen
  if (recent.length < 8 && Content.stories.length < Content.catalog.length) Content.loadAll().then(() => currentView === "today" && RENDER.today());

  let next;
  if (!gate) next = `
    <p><b>Zuerst die Tagesabfrage:</b> ${due} ${due === 1 ? "Karte ist" : "Karten sind"} fällig. Danach sind Geschichten und neue Wörter freigeschaltet.</p>
    <button class="primary big" data-act="session">Tagesabfrage starten · ${due}</button>`;
  else if (savedN && allowance) next = `<p class="ok-line">✓ Tagesabfrage erledigt</p><button class="primary big" data-goto="saved">Neue Karten aus der Merkliste wählen</button>`;
  else next = `<p class="ok-line">✓ Tagesabfrage erledigt</p><p class="hint">Hör einfach weiter – die Geschichte ist das Wichtigste.</p>`;
  if (practiceN) next += `<p class="hint">Fach 1 kannst du heute noch beliebig üben (${practiceN} ${practiceN === 1 ? "Karte" : "Karten"}). <button class="link" data-act="practice">Jetzt üben</button></p>`;

  $("#today").innerHTML = `
    <div class="panel today-next">${next}</div>
    <div class="panel story-hero ${gate ? "" : "locked"}">
      ${tapestry(story, (Content.coverage(story.id, Store.mastery) || {}).pct, "large")}
      <div class="story-hero-body">
        <span class="kicker">Aktuelle Geschichte</span> ${levelBadge(story.level)}
        <h2><span class="jp">${story.titleJp}</span> <small>${escapeHtml(story.titleDe)}</small></h2>
        <div class="progress"><div class="progress-bar" style="width:${(prog.position / story.flat.length) * 100}%"></div></div>
        <p class="hint">${started ? `Satz ${prog.position + 1} von ${story.flat.length}` : "Noch nicht begonnen"} · ${prog.listenCount}× gehört</p>
        <div class="row">
          ${gate ? `<button class="primary" data-open-story="${story.id}">▶ ${started ? "Weiterhören" : "Anhören"}</button>`
            : `<button class="primary" disabled>🔒 Nach der Tagesabfrage</button>`}
          <button class="secondary" data-goto="library">Andere Geschichte</button>
        </div>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><b>${due}</b><span>Karten fällig<small>morgen ${tomorrow}</small></span></div>
      <div class="stat"><b>${gate ? allowance : "–"}</b><span>neue Karten heute möglich</span></div>
      <div class="stat"><b>${savedN}</b><span>Wörter in der Merkliste</span></div>
      <div class="stat"><b>${Store.streak()}</b><span>Lerntage in Folge</span></div>
    </div>
    <button class="panel today-kanji" data-goto="kanji">
      <span class="jp">漢</span>
      <span><b>Kanji nach Heisig</b> · Rahmen ${Heisig.unlocked} von ${Heisig.TOTAL}${kanjiDue ? ` · <b>${kanjiDue}</b> fällig` : ""} · morgen ${kanjiTomorrow}</span>
      <span class="hint">→</span>
    </button>
    ${recent.length ? `<div class="panel"><h3>Zuletzt gelernt & gesammelt</h3><div class="chips">${recent.map(r =>
      `<span class="chip"><span class="jp">${wordHtml(r.vid)}</span> ${escapeHtml(DICT[r.vid].de)} <small>${r.label}</small></span>`).join("")}</div></div>` : ""}`;
};
document.addEventListener("click", e => {
  const b = e.target.closest("#lib-tab button");
  if (b) { libTab = b.dataset.v; RENDER.library(); }
});
$("#today").addEventListener("click", e => {
  if (e.target.closest('[data-act="session"]')) { showView("deck"); Deck.start("due"); }
  if (e.target.closest('[data-act="practice"]')) { showView("deck"); Deck.start("practice"); }
});

// ---------- Bibliothek ----------
// Zwei Ansichten: „Offen“ (Liste) und „Fertig gewebt“ (Galerie der Geschichten, deren Wörter alle sitzen –
// als gewusst markiert, abgeschlossen oder ab Fach 4). Fällt ein Wort zurück, ist die Geschichte wieder offen.
let libTab = "open";
const storyDone = cov => !!cov && cov.unknownWords === 0;
RENDER.library = () => {
  const due = Store.dueQueue().length;
  const rows = Content.catalog.map(m => {
    const s = Content.story(m.id); // null, solange noch nicht geladen
    return { m, s, cov: s && Content.coverage(m.id, Store.mastery) };
  });
  const done = rows.filter(r => storyDone(r.cov));
  if (!done.length) libTab = "open";
  const tabs = done.length ? `
    <div class="toolbar lib-tabs"><div class="segmented" id="lib-tab">
      <button data-v="open" class="${libTab === "open" ? "active" : ""}">Offen · ${rows.length - done.length}</button>
      <button data-v="done" class="${libTab === "done" ? "active" : ""}">完 Fertig gewebt · ${done.length}</button>
    </div></div>` : "";
  const gate = due ? `
    <div class="panel gate-note">🔒 Zuerst die Tagesabfrage (${due} ${due === 1 ? "Karte" : "Karten"}), dann geht's mit den Geschichten weiter.
      <button class="primary" data-goto-session>Tagesabfrage starten</button></div>` : "";
  const body = libTab === "done" ? `
    <div class="done-gallery">${done.map(({ m, s }) => {
      const p = Store.progress(m.id);
      return `<button class="done-item" data-open-story="${m.id}">
          ${tapestry(m, 100, "gallery")}
          <b class="jp">${m.titleJp}</b><small>${escapeHtml(m.titleDe)}</small>
          <span class="meta">${levelBadge(m.level)}${p.listenCount ? ` · ${p.listenCount}× gehört` : ""}</span>
        </button>`;
    }).join("")}</div>`
    : rows.filter(r => !storyDone(r.cov)).map(({ m, s, cov }) => {
    const p = Store.progress(m.id);
    const covCls = !cov ? "" : cov.pct >= 90 ? "high" : cov.pct >= 60 ? "mid" : "low";
    // Was von den noch nicht gefestigten Wörtern schon unterwegs ist
    const open = cov ? [
      cov.learning ? `${cov.learning} in der Lernkartei` : "",
      cov.saved ? `${cov.saved} auf der Merkliste` : "",
      cov.fresh ? `${cov.fresh} neu` : "",
    ].filter(Boolean).join(" · ") : "";
    return `
      <button class="story-card" data-open-story="${m.id}">
        ${tapestry(m, cov ? Math.min(cov.pct, 99) : null, "small")}
        <div class="story-card-body">
          <b>${levelBadge(m.level)} <span class="jp">${m.titleJp}</span> <small>${escapeHtml(m.titleDe)}</small></b>
          <span class="desc">${escapeHtml(m.description)}</span>
          <span class="meta">${m.own ? "Eigene Geschichte · " : ""}${levelRest(m.level) ? `${escapeHtml(levelRest(m.level))} · ` : ""}${escapeHtml(m.genre)}${s ? ` · ${s.scenes.length} ${s.scenes.length === 1 ? "Szene" : "Szenen"} · ca. ${estMinutes(s)} Min.` : ""}${p.listenCount ? ` · ${p.listenCount}× gehört` : ""}</span>
          ${cov ? `<span class="coverage ${covCls}" title="Anteil der Wörter im Text, die sitzen: als bekannt markiert oder in der Lernkartei ab Fach 4 (ohne Partikel und Namen)">
            <span class="coverage-bar"><span style="width:${cov.pct}%"></span></span>
            Du kennst ${cov.pct} % der Wörter</span>
            ${open ? `<span class="meta cov-open">Noch offen: ${open}</span>` : ""}` : `<span class="meta">wird geladen …</span>`}
          ${s && p.position > 0 ? `<div class="progress"><div class="progress-bar" style="width:${(p.position / s.flat.length) * 100}%"></div></div>` : ""}
        </div>
      </button>`;
  }).join("");
  $("#library").innerHTML = gate + tabs + body;
  // Fehlende Geschichten im Hintergrund laden, dann Abdeckung anzeigen
  if (Content.stories.length < Content.catalog.length) Content.loadAll().then(() => currentView === "library" && RENDER.library());
};

// ---------- Merkliste ----------
const selected = new Set();
const SAVED_FILTERS = { all: "Alle", done: "Kanji gelernt", part: "teilweise" };
const savedSort = () => (["story", "kanji"].includes(Store.db.prefs.savedSort) ? Store.db.prefs.savedSort : "rank");
const savedFilter = () => (Store.db.prefs.savedFilter in SAVED_FILTERS ? Store.db.prefs.savedFilter : "all");
const kanjiOf = vid => Heisig.wordState(Content.display(vid));
const matchesFilter = (it, f) => f === "all" || kanjiOf(it.vocabId).state === (f === "done" ? "all" : "some");
// Merkliste gefiltert und geordnet: häufigste zuerst; bei „Kanji“ die schon lesbaren, dann nach dem Rahmen,
// ab dem alle Kanji gelernt sind, dann Wörter mit Zeichen außerhalb des Bands und zuletzt Wörter ohne Kanji
function savedList() {
  const f = savedFilter();
  const list = Store.db.saved.filter(it => matchesFilter(it, f))
    .sort((a, b) => Content.byRank(a.vocabId, b.vocabId) || b.savedAt - a.savedAt);
  if (savedSort() !== "kanji") return list;
  const key = new Map(list.map(it => {
    const k = kanjiOf(it.vocabId);
    return [it, k.state === "all" ? 0 : k.until || (k.state === "none" ? 1e6 : 1e5)];
  }));
  return list.sort((a, b) => key.get(a) - key.get(b));
}
function kanjiBadge(vid) {
  const k = kanjiOf(vid);
  if (k.state === "none") return "";
  if (k.state === "all") return ` <span class="rank top" title="Alle Kanji dieses Worts sind in deiner Kanji-Kartei">✓ Kanji gelernt</span>`;
  return ` <span class="rank" title="${k.got} von ${k.total} Kanji in deiner Kartei">${k.got ? `${k.got}/${k.total} · ` : ""}${k.until ? `Kanji ab Rahmen ${k.until}` : "Kanji nicht im Heisig-Band"}</span>`;
}
RENDER.saved = () => {
  const gate = Store.gateOpen();
  const allowance = gate ? Store.newAllowance() : 0;
  const lapses = Store.lapsesToday();
  for (const vid of [...selected]) if (!Store.savedOf(vid)) selected.delete(vid);
  const sort = savedSort(), filter = savedFilter();
  const list = savedList();
  // Nur sichtbare Wörter bleiben ausgewählt
  const visible = new Set(list.map(it => it.vocabId));
  for (const vid of [...selected]) if (!visible.has(vid)) selected.delete(vid);
  const limit = Store.dayLimit();
  let limitText = `Heute kannst du noch <b>${allowance}</b> ${allowance === 1 ? "neue Karte" : "neue Karten"} aktivieren.`;
  if (lapses) limitText += ` ${lapses} ${lapses === 1 ? "Platz ist" : "Plätze sind"} schon durch Karten belegt, die heute zurück in Fach 1 gefallen sind.`;
  if (allowance === 0) limitText = `Für heute ist Fach 1 voll (${limit} Karten inklusive Rückfälle).`;
  if (gate) {
    const tomorrow = Store.forecast()[0], plus = selected.size;
    limitText += ` Morgen fällig: <b>${tomorrow}</b>${plus ? ` + ${plus} ausgewählt = <b>${tomorrow + plus}</b>` : ""}.`;
  }
  if (gate) limitText += ` <button class="link" data-act="raise">Limit heute um 5 erhöhen</button>`;
  if (!gate) limitText = `🔒 Erst die Tagesabfrage erledigen (${Store.dueQueue().length} fällig) – dann kannst du neue Karten aktivieren. <button class="link" data-goto-session>Tagesabfrage starten</button>`;

  const item = it => {
    const vid = it.vocabId;
    const fo = Fund.origin(it.fund, vid);
    const s = fo ? null : Content.sentence(it.sentenceId) || Content.firstSentenceAny(vid);
    return `
        <li class="saved-item ${selected.has(vid) ? "selected" : ""}">
          <label class="saved-check"><input type="checkbox" data-vid="${escapeHtml(vid)}" ${selected.has(vid) ? "checked" : ""}></label>
          <div class="saved-body">
            <div><span class="saved-word jp">${wordHtml(vid)}</span> <span class="saved-de">${escapeHtml(DICT[vid].de)}</span>${rankBadge(vid)}${kanjiBadge(vid)}</div>
            ${s ? `<div class="saved-ex jp">${Content.sentenceHtml(s, { highlight: vid })}</div><div class="saved-ex-de">${escapeHtml(s.de)}</div>` : ""}
            ${fo && fo.html ? `<div class="saved-ex jp">${fo.html}</div>${fo.de ? `<div class="saved-ex-de">${escapeHtml(fo.de)}</div>` : ""}` : ""}
            <div class="meta">${fo ? `<a href="#" data-fund-item="${escapeHtml(it.fund.id)}">${escapeHtml(fo.catName)} · Fundstück</a> · ` : ""}${s ? `<a href="#" data-open-story="${s.storyId}" data-pos="${s.flatIndex}">${storyTitle(s.storyId)} · Szene ${s.sceneIndex + 1}</a> · ` : ""}${it.source === "check" ? "Wortschatz-Check" : "markiert"}</div>
          </div>
          <div class="saved-tools">
            <button class="icon-btn" data-say="${escapeHtml(vid)}" title="Anhören">🔊</button>
            <button class="icon-btn" data-remove="${escapeHtml(vid)}" title="Aus der Merkliste entfernen">×</button>
          </div>
        </li>`;
  };
  let body;
  if (sort === "story") {
    // Nach Geschichte gruppiert (Reihenfolge wie in der Bibliothek), innerhalb nach Häufigkeit
    const groups = savedByStory(list);
    body = groups.map(g => `
      <div class="saved-group">
        <div class="saved-group-head">
          <h3>${g.fund ? `${escapeHtml(g.titleDe)} <small>Fundstücke</small>` : g.id ? `<span class="jp">${escapeHtml(g.titleJp)}</span> <small>${escapeHtml(g.titleDe)}</small>` : "Ohne Geschichte"} <span class="count">${g.items.length}</span></h3>
          ${allowance ? `<button class="link" data-act="suggest-story" data-story="${escapeHtml(g.id)}">Diese auswählen</button>` : ""}
        </div>
        <ul class="saved-list">${g.items.map(item).join("")}</ul>
      </div>`).join("");
  } else body = `<ul class="saved-list">${list.map(item).join("")}</ul>`;

  $("#saved").innerHTML = Store.db.saved.length ? `
    <div class="panel saved-head">
      <p>${limitText}</p>
      <div class="row">
        <button class="secondary" data-act="suggest" ${allowance && list.length ? "" : "disabled"}>Vorschlag auswählen</button>
        <button class="primary" data-act="activate" ${selected.size && allowance ? "" : "disabled"}>In die Lernkartei (${selected.size})</button>
      </div>
    </div>
    <div class="saved-sort"><span class="hint">Ordnen nach</span>
      <div class="segmented small" id="saved-sort"><button data-v="rank">Häufigkeit</button><button data-v="story">Geschichte</button><button data-v="kanji">Kanji</button></div>
    </div>
    <div class="saved-sort"><span class="hint">Zeigen</span>
      <div class="segmented small" id="saved-filter">${Object.entries(SAVED_FILTERS).map(([k, t]) =>
        `<button data-v="${k}">${t} (${Store.db.saved.filter(it => matchesFilter(it, k)).length})</button>`).join("")}</div>
    </div>
    ${list.length ? body : `<p class="hint on-page">Auf der Merkliste ist gerade kein solches Wort. Mit jedem neuen Kanji können welche dazukommen – die Ordnung „Kanji“ zeigt, welche als Nächstes drankommen.</p>`}` : `
    <div class="panel empty">
      <p>Deine Merkliste ist noch leer.</p>
      <p class="hint">Tippe beim Hören oder Lesen auf ein Wort und wähle „Zur Merkliste“ – oder mache nach einer Geschichte den Wortschatz-Check.</p>
      <button class="primary" data-goto="library">Zu den Geschichten</button>
    </div>`;
  if (Store.db.saved.length) {
    segmented($("#saved-sort"), sort, v => { Store.db.prefs.savedSort = v; Store.persist(); RENDER.saved(); });
    segmented($("#saved-filter"), filter, v => { Store.db.prefs.savedFilter = v; Store.persist(); RENDER.saved(); });
  }
  // Für die Gruppierung müssen alle Geschichten geladen sein
  if (sort === "story" && Content.stories.length < Content.catalog.length) Content.loadAll().then(() => currentView === "saved" && RENDER.saved());
};
// Merkliste nach Geschichte gruppieren: Geschichte des gemerkten Satzes, sonst erstes Vorkommen
function savedByStory(list) {
  const groups = new Map();
  for (const it of list) {
    const s = Content.sentence(it.sentenceId) || Content.firstSentenceAny(it.vocabId);
    // Wörter aus Fundstücken stehen unter ihrer Kategorie (z. B. One Piece)
    const id = it.fund ? `fund:${it.fund.cat}` : s ? s.storyId : (it.sentenceId ? it.sentenceId.split("/")[0] : "");
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(it);
  }
  const order = id => {
    if (id.startsWith("fund:")) return 1e6 + Fund.catOrder(id.slice(5));
    const i = Content.catalog.findIndex(m => m.id === id); return i < 0 ? Infinity : i;
  };
  return [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([id, items]) => {
    if (id.startsWith("fund:")) return { id, fund: true, titleJp: "", titleDe: Fund.catName(id.slice(5)), items };
    const m = Content.catalog.find(x => x.id === id) || {};
    return { id, titleJp: m.titleJp || id, titleDe: m.titleDe || "", items };
  });
}
$("#saved").addEventListener("change", e => {
  const box = e.target.closest("input[data-vid]");
  if (!box) return;
  const vid = box.dataset.vid;
  const allowance = Store.gateOpen() ? Store.newAllowance() : 0;
  if (box.checked && selected.size >= allowance) {
    box.checked = false;
    toast(Store.gateOpen() ? `Heute sind höchstens ${allowance} neue Karten möglich.` : "Erst die Tagesabfrage erledigen.");
    return;
  }
  box.checked ? selected.add(vid) : selected.delete(vid);
  RENDER.saved();
});
$("#saved").addEventListener("click", e => {
  if (e.target.closest("a[data-open-story]")) e.preventDefault();
  const say = e.target.closest("[data-say]");
  if (say) { Speech.say(Content.reading(say.dataset.say), 0.85); return; }
  const rm = e.target.closest("[data-remove]");
  if (rm) { selected.delete(rm.dataset.remove); Store.unsave(rm.dataset.remove); RENDER.saved(); return; }
  const act = e.target.closest("[data-act]");
  if (!act) return;
  if (act.dataset.act === "suggest") {
    // Die ersten der angezeigten Liste (häufigste bzw. nach Kanji)
    selected.clear();
    savedList().slice(0, Store.newAllowance()).forEach(it => selected.add(it.vocabId));
    RENDER.saved();
  } else if (act.dataset.act === "suggest-story") {
    // Häufigste Wörter einer Geschichte, bis das Tageslimit erreicht ist
    const g = savedByStory(savedList()).find(x => x.id === act.dataset.story);
    selected.clear();
    if (g) g.items.slice(0, Store.newAllowance()).forEach(it => selected.add(it.vocabId));
    RENDER.saved();
  } else if (act.dataset.act === "raise") {
    Store.raiseLimit(5);
    toast(`Heute sind jetzt bis zu ${Store.dayLimit()} neue Karten möglich.`);
    RENDER.saved();
  } else if (act.dataset.act === "activate") {
    const n = Store.activate([...selected]);
    selected.clear();
    toast(`${n} ${n === 1 ? "Karte" : "Karten"} in Fach 1 – los geht's!`);
    showView("deck");
  }
});

// ---------- Wortschatz-Check ----------
const Check = (() => {
  let C = null; // { storyId, list, i, revealed, known, saved, scene, next, first }

  // Neue Wörter eines Kapitels (Szene), häufigste der Geschichte zuerst; dazu der erste Satz im Kapitel
  function sceneWords(storyId, sceneIndex) {
    const story = Content.story(storyId);
    if (!story) return [];
    const first = {};
    for (const s of story.scenes[sceneIndex].sentences)
      for (const v of s.vocabIds) if (v && !(v in first) && Content.isLearnable(v)) first[v] = s.id;
    return Object.keys(first).filter(v => Store.status(v) === "unknown").sort((a, b) => story.freq[b] - story.freq[a])
      .map(v => ({ vid: v, sid: first[v] }));
  }

  // opts.scene: nur die Wörter eines Kapitels (beim ersten Hören), opts.next: Satz, mit dem es danach weitergeht
  function start(storyId, opts = {}) {
    Content.load(storyId).then(story => {
      let list, first = {};
      if (opts.scene != null) {
        const words = sceneWords(storyId, opts.scene);
        list = words.map(w => w.vid);
        words.forEach(w => (first[w.vid] = w.sid));
      } else list = Content.storyVocab(storyId).filter(v => Store.status(v) === "unknown");
      for (const v of list) first[v] = first[v] || story.firstSentence[v];
      C = { storyId, list, i: 0, revealed: false, known: 0, saved: 0, scene: opts.scene ?? null, next: opts.next ?? null, first };
      showView("check");
    }).catch(e => toast(e.message));
  }
  // Abfrage beendet (fertig oder abgebrochen): Kapitel gilt als abgefragt
  function closeScene() {
    if (C && C.scene != null) Store.markSceneChecked(C.storyId, C.scene);
  }

  function render() {
    const el = $("#check");
    if (!C) {
      el.innerHTML = `<h2>Wortschatz-Check</h2><p class="hint">Wähle eine Geschichte:</p>
        <div class="row wrap">${Content.catalog.map(s => `<button class="secondary" data-check="${s.id}"><span class="jp">${s.titleJp}</span></button>`).join("")}</div>`;
      return;
    }
    const story = Content.story(C.storyId);
    const sceneLabel = C.scene != null ? `Kapitel ${C.scene + 1} von ${story.scenes.length} · ${escapeHtml(story.scenes[C.scene].title)}` : "";
    if (C.i >= C.list.length && C.scene != null) {
      closeScene();
      const last = C.next == null;
      el.innerHTML = `
        <h2>${last ? "おわり – Geschichte fertig" : `Kapitel ${C.scene + 1} geschafft`}</h2>
        <p class="hint">${sceneLabel}</p>
        <p>${C.list.length ? `<b>${C.known}</b> Wörter kanntest du schon, <b>${C.saved}</b> sind jetzt in deiner Merkliste.` : "Keine neuen Wörter in diesem Kapitel."}</p>
        <div class="row wrap">
          ${last ? `${Store.db.saved.length ? `<button class="primary" data-goto="saved">Zur Merkliste</button>` : ""}
            <button class="secondary" data-open-story="${story.id}" data-pos="0">Zurück zur Geschichte</button>`
            : `<button class="primary big" data-act="continue">▶ Weiter mit Kapitel ${C.scene + 2}</button>
            <button class="secondary" data-goto="saved">Zur Merkliste</button>`}
        </div>`;
      return;
    }
    if (C.i >= C.list.length) {
      el.innerHTML = `
        <h2>Check abgeschlossen</h2>
        <p>${C.list.length ? `<b>${C.known}</b> Wörter kanntest du schon, <b>${C.saved}</b> sind jetzt in deiner Merkliste.`
          : "In dieser Geschichte gibt es keine neuen Wörter mehr zu prüfen – alle sind bekannt, gemerkt oder in der Lernkartei."}</p>
        <div class="row wrap">
          ${Store.db.saved.length ? `<button class="primary" data-goto="saved">Zur Merkliste</button>` : ""}
          <button class="secondary" data-open-story="${story.id}">Zurück zur Geschichte</button>
        </div>`;
      return;
    }
    const vid = C.list[C.i];
    const s = Content.sentence(C.first[vid]);
    el.innerHTML = `
      ${C.scene != null && C.i === 0 && !C.revealed ? `<p class="check-intro">Kapitel-Abfrage: die neuen Wörter aus <b>Kapitel ${C.scene + 1}</b>, bevor es weitergeht.</p>` : ""}
      <div class="check-top">
        <span class="hint">Wort ${C.i + 1} von ${C.list.length} · <span class="jp">${story.titleJp}</span>${C.scene != null ? ` · Kapitel ${C.scene + 1}` : ""}</span>
        <button class="link" data-act="finish">${C.scene != null ? "Überspringen" : "Check beenden"}</button>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${(C.i / C.list.length) * 100}%"></div></div>
      <div class="check-word jp">${wordHtml(vid)}</div>
      <p class="hint center">Was bedeutet das Wort? Überlege – dann aufdecken.</p>
      <div class="check-ex"><p class="jp">${Content.sentenceHtml(s, { highlight: vid })}</p>
        ${C.revealed ? `<p class="de">${escapeHtml(s.de)}</p>` : ""}</div>
      ${C.revealed ? `<div class="check-answer">${escapeHtml(DICT[vid].de)} <small>${escapeHtml(DICT[vid].ro || kanaToRomaji(DICT[vid].r))}</small></div>` : ""}
      <div class="row center">
        <button class="secondary" data-act="say">🔊 Anhören</button>
        ${C.revealed ? `
          <button class="rate bad" data-act="unknown">✗ Nicht gewusst <kbd>1</kbd></button>
          <button class="rate good" data-act="known">✓ Gewusst <kbd>2</kbd></button>`
          : `<button class="primary" data-act="reveal">Aufdecken <kbd>Leertaste</kbd></button>`}
      </div>`;
  }
  RENDER.check = render;

  function answer(known) {
    const vid = C.list[C.i];
    if (known) { Store.setKnown(vid, true); C.known++; }
    else if (Store.saveWord(vid, C.first[vid], "check")) C.saved++;
    C.i++;
    C.revealed = false;
    render();
  }

  $("#check").addEventListener("click", e => {
    const chk = e.target.closest("[data-check]");
    if (chk) { start(chk.dataset.check); return; }
    const act = e.target.closest("[data-act]");
    if (!act || !C) return;
    const vid = C.list[C.i];
    switch (act.dataset.act) {
      case "reveal": C.revealed = true; render(); break;
      case "say": Speech.say(Content.reading(vid), 0.85); break;
      case "known": answer(true); break;
      case "unknown": answer(false); break;
      case "finish": C.i = C.list.length; render(); break;
      case "continue": { const { storyId, next } = C; C = null; Player.resume(storyId, next); break; }
    }
  });

  function onKey(e) {
    if (!C || C.i >= C.list.length) return;
    if (e.key === " " && !C.revealed) { e.preventDefault(); C.revealed = true; render(); }
    else if (C.revealed && e.key === "1") answer(false);
    else if (C.revealed && e.key === "2") answer(true);
  }
  return { start, onKey, sceneWords };
})();

// ---------- Lernkartei ----------
const Deck = (() => {
  let S = null; // { mode: "due" | "extra" | "practice" | "leech", queue, revealed, done, good, again, noteEdit }
  const counts = () => S.mode === "due" || S.mode === "extra";   // zählt als Abfrage (Fach ändert sich)
  const MODE_LABEL = { due: "Tagesabfrage", extra: "Zusatzrunde", practice: "Fach 1 üben – zählt nicht", leech: "Wackelwörter üben – zählt nicht" };
  let openBox = 0; // Fach, dessen Wortliste in der Übersicht aufgeklappt ist
  const BOX_HELP = ["", "täglich", "nach 2 Tagen", "nach 5 Tagen", "nach 10 Tagen", "nach 25 Tagen; gewusst → abgeschlossen"];

  // Knopf für die freiwillige Zusatzrunde (nur wenn die Tagesgrenze erreicht ist und noch Karten fällig sind)
  function extraBtn(cls = "secondary") {
    const n = Store.extraQueue().length;
    return n ? `<button class="${cls}" data-act="start-extra">＋ Weitere ${n} fällige ${n === 1 ? "Karte" : "Karten"} abfragen</button>` : "";
  }

  function renderOverview() {
    const now = Date.now();
    const due = Store.dueQueue(now);
    const dueTotal = Store.dueTotal(now);
    const practice = Store.practiceCards(now);
    const boxes = [1, 2, 3, 4, 5].map(b => Store.db.cards.filter(c => c.box === b));
    const nextDue = Store.db.cards.filter(c => c.dueAt > now).sort((a, b) => a.dueAt - b.dueAt)[0];
    const allowance = Store.newAllowance(now);
    const box1Due = due.filter(c => c.box === 1).length;
    let head;
    if (due.length) head = `
      <p><b>Tagesabfrage:</b> ${due.length} ${due.length === 1 ? "Karte" : "Karten"}${box1Due ? ` – zuerst ${box1Due} aus Fach 1` : ""}.
        Gewusst → ein Fach weiter, nicht gewusst → zurück in Fach 1.</p>
      <button class="primary big" data-act="start-due">Tagesabfrage starten</button>
      <p class="hint">Danach sind Geschichten und neue Wörter freigeschaltet.</p>`;
    else if (dueTotal) head = `<p class="ok-line">✓ Tagesabfrage erledigt (${Scheduler.MAX_REVIEWS_PER_DAY} Karten).</p>
      <p class="hint">Noch ${dueTotal} weitere ${dueTotal === 1 ? "Karte ist" : "Karten sind"} fällig. Sie kommen morgen dran – oder du holst sie jetzt auf.</p>
      ${extraBtn("primary")}`;
    else head = `<p class="ok-line">✓ Tagesabfrage erledigt</p>${nextDue ? `<p class="hint">Nächste Abfrage: <b>${fmtDue(nextDue.dueAt)}</b>.</p>` : ""}`;
    $("#deck").innerHTML = `
      <div class="panel deck-head">
        ${head}
        <div class="row center">
          ${practice.length ? `<button class="secondary" data-act="start-practice">Fach 1 üben · ${practice.length} (zählt nicht)</button>` : ""}
          ${!due.length && Store.db.saved.length && allowance ? `<button class="secondary" data-goto="saved">＋ Neue Karten aus der Merkliste (${allowance} frei)</button>` : ""}        </div>
      </div>
      ${Store.db.cards.length ? forecastHtml(Store.forecast(now), due.length, now) : ""}
      <div class="boxes4 boxes5">${boxes.map((cards, i) => {
        const b = i + 1;
        const dueN = cards.filter(c => Scheduler.isDue(c, now)).length;
        return `
          <button class="box4 box4-${b} ${openBox === b ? "open" : ""}" data-box="${b}" aria-expanded="${openBox === b}" title="Wörter in Fach ${b} anzeigen">
            <div class="box4-head"><b>Fach ${b}</b><span>${Scheduler.BOX_NAMES[b]}</span></div>
            <div class="box4-count">${cards.length}</div>
            <div class="box4-due">${dueN ? `${dueN} fällig` : "&nbsp;"}</div>
            <div class="box4-help">${BOX_HELP[b]}</div>
            <div class="box4-words">${cards.slice(0, 10).map(c => `<span class="jp">${escapeHtml(Content.display(c.vocabId))}</span>`).join(" ")}${cards.length > 10 ? ` +${cards.length - 10}` : ""}</div>
          </button>`;
      }).join("")}</div>
      ${openBox ? boxList(openBox, boxes[openBox - 1], now) : ""}
      ${leechPanel(now)}
      ${listenPanel()}
      ${Store.db.cards.length ? "" : `<p class="hint on-page">Noch keine Karten. Sammle Wörter in den Geschichten und aktiviere bis zu ${Scheduler.MAX_NEW_PER_DAY} pro Tag aus der Merkliste.</p>`}`;
  }

  // Wackelwörter: mehrmals zurückgefallene Karten, frei üben (ohne Wirkung auf Fach und Fälligkeit)
  function leechPanel(now) {
    const list = Store.leeches();
    if (!list.length) return "";
    return `
      <div class="panel leech-panel">
        <div class="box-list-head">
          <h3>Wackelwörter <span class="count">${list.length}</span></h3>
          <button class="secondary" data-act="start-leech">Üben (zählt nicht)</button>
        </div>
        <p class="hint">Schon ${Store.LEECH_LAPSES}× oder öfter zurück in Fach 1 gefallen. Beim Aufdecken zeigt die Abfrage weitere Beispielsätze, und du kannst eine eigene Merkhilfe schreiben.</p>
        <details class="fold"><summary>Alle anzeigen</summary>
          <ul class="box-words">${list.map(c => {
            const v = DICT[c.vocabId] || {};
            return `
            <li><button class="box-word" data-vid="${escapeHtml(c.vocabId)}" data-sid="${escapeHtml(c.sentenceId || "")}">
              <span class="jp">${wordHtml(c.vocabId)}</span>
              <span class="box-word-de">${escapeHtml(v.de || "")}${Store.wordNote(c.vocabId) ? " ✎" : ""}</span>
              <span class="box-word-meta"><span class="lapses" title="So oft aus einem höheren Fach zurückgefallen">↺ ${c.lapseCount}</span> Fach ${c.box} · ${fmtDue(c.dueAt, now)}</span>
            </button></li>`;
          }).join("")}</ul>
        </details>
      </div>`;
  }

  // Stufenkartei (js/listen.js): Wörter ab Fach 5 und gewusste Wörter, vom Lesen bis zum Selbst-Sagen.
  // Beim ersten Mal Geschichten und Top 2000 laden, Wörter aufnehmen, dann neu zeichnen.
  let listenLoaded = false;
  function listenPanel() {
    if (!Store.db.cards.some(c => c.box >= 5) && !Object.keys(Store.db.userVocab).some(v => Store.status(v) === "known")) return "";
    if (!listenLoaded) {
      listenLoaded = true;
      Listen.ready().then(() => { Listen.sync(); if (currentView === "deck" && !S) renderOverview(); });
    }
    const { counts: c, due } = Listen.summary();
    return `
      <div class="panel read-panel listen-panel">
        <div><b>段 Stufenkartei</b> <span class="hint">庫 ${c[1]} · 読 ${c[2]} · 聞 ${c[3]} · 話 ${c[4]} · 確 ${c[5]} · 🥇 ${c[6]}</span>
          <p class="hint">Gewusste Wörter Stufe für Stufe: lesen, hören, selbst sagen – freiwillig, in Päckchen zu 10.</p></div>
        <button class="secondary" data-goto="listen">段 Stufenkartei${due ? ` · ${due} fällig` : ""}</button>
      </div>`;
  }

  // Abgeschlossene und gewusste Wörter: Lesecheck (js/reading.js) – nicht mehr verlinkt, ersetzt durch die Stufenkartei
  function readPanel(now) {
    const done = Store.doneCount();
    const known = Object.keys(Store.db.userVocab).filter(Store.readCheckable).length;
    if (!known) return "";
    const loaded = Content.stories.length >= Content.catalog.length;
    if (!loaded) Content.loadAll().then(() => { if (currentView === "deck" && !S) renderOverview(); });
    const due = loaded ? ReadCheck.dueWords(now).length : null;
    return `
      <div class="panel read-panel">
        <div><b>✓ Gewusst: ${known} Wörter</b>${done ? ` <span class="hint">· davon ${done} in Fach 5 abgeschlossen</span>` : ""}
          <p class="hint">Keine Kartenabfrage mehr – der Lesecheck bestätigt sie alle ${Store.READ_INTERVAL} Tage in Sätzen aus deinen Geschichten.</p></div>
        <button class="secondary" data-goto="reading">読 Lesecheck${due ? ` · ${due} fällig` : ""}</button>
      </div>`;
  }

  // Wortliste eines Fachs: als Nächstes fällige zuerst
  function boxList(b, cards, now) {
    const list = [...cards].sort((x, y) => x.dueAt - y.dueAt || Content.byRank(x.vocabId, y.vocabId));
    return `
      <div class="panel box-list box-list-${b}" id="box-list">
        <div class="box-list-head">
          <h3>Fach ${b} · ${Scheduler.BOX_NAMES[b]} <span class="count">${list.length}</span></h3>
          <button class="link" data-act="close-box">Schließen</button>
        </div>
        ${list.length ? `<ul class="box-words">${list.map(c => {
          const v = DICT[c.vocabId] || {};
          return `
          <li><button class="box-word" data-vid="${escapeHtml(c.vocabId)}" data-sid="${escapeHtml(c.sentenceId || "")}">
            <span class="jp">${wordHtml(c.vocabId)}</span>
            <span class="box-word-de">${escapeHtml(v.de || "")}</span>
            <span class="box-word-meta">${c.lapseCount ? `<span class="lapses" title="So oft aus einem höheren Fach zurückgefallen">↺ ${c.lapseCount}</span> ` : ""}${fmtDue(c.dueAt, now)}</span>
          </button></li>`;
        }).join("")}</ul>` : `<p class="hint">In diesem Fach liegen gerade keine Karten.</p>`}
      </div>`;
  }

  // mode "due": Pflichtabfrage der fälligen Karten · "practice": Fach 1 frei üben (ohne Wirkung)
  function start(mode = "due") {
    // Welche Karten drankommen, bestimmt der Scheduler; die Reihenfolge ist zufällig
    const cards = shuffle(mode === "practice" ? Store.practiceCards() : mode === "extra" ? Store.extraQueue() : mode === "leech" ? Store.leeches() : Store.dueQueue());
    if (!cards.length) { toast(mode === "practice" ? "In Fach 1 ist heute nichts zu üben." : mode === "leech" ? "Gerade gibt es keine Wackelwörter." : "Gerade ist keine Karte fällig."); renderOverview(); return; }
    S = { mode, queue: cards.map(c => c.id), revealed: false, done: 0, good: 0, again: 0, context: 0, sentence: false, noteEdit: false };
    renderSession(true);
  }

  // Hilfe für Wackelwörter (und Wörter mit Merkhilfe): eigene Merkhilfe, weitere Beispielsätze
  function leechHelp(card, s) {
    const vid = card.vocabId, note = Store.wordNote(vid);
    const leech = Store.isLeech(card);
    const more = leech ? Content.sentencesWith(vid, 4).filter(x => !s || x.id !== s.id).slice(0, 2) : [];
    return `
      <div class="leech-help">
        ${leech ? `<p class="leech-title"><b>Wackelwort</b> · schon ${card.lapseCount}× zurück in Fach 1</p>` : ""}
        ${S.noteEdit ? `
          <textarea id="leech-note" class="text-input" rows="2" placeholder="Eselsbrücke, Bild, ähnlich klingendes Wort …">${escapeHtml(note)}</textarea>
          <div class="row center"><button class="secondary" data-act="note-cancel">Abbrechen</button><button class="primary" data-act="note-save">Merkhilfe speichern</button></div>`
        : note ? `<p class="leech-note">✎ ${escapeHtml(note)} <button class="link" data-act="note-edit">ändern</button></p>`
        : `<button class="link" data-act="note-edit">✎ Eigene Merkhilfe schreiben</button>`}
        ${more.length ? `<div class="leech-more"><p class="hint">Weitere Beispiele:</p>${more.map(x => `
          <p class="jp">${Content.sentenceHtml(x, { highlight: vid, furigana: true, statusOf: Store.look, tabbable: true })}</p>
          <p class="de">${escapeHtml(x.de)}</p>`).join("")}</div>` : ""}
      </div>`;
  }

  // „Im Satz verstanden“: nur in der echten Abfrage und ab Fach 2 (in Fach 1 ändert es nichts)
  const canContext = card => counts() && card.box > 1;

  // Beispielsatz: aus dem Fundstück, aus dem das Wort stammt, sonst aus den Geschichten
  function sentenceFor(card) {
    return (card.fund && Fund.sentence(card.fund.id)) || Content.sentence(card.sentenceId) || Content.firstSentenceAny(card.vocabId);
  }
  const playSentence = s => s.fund ? Speech.say(s.text, 0.9) : Player.playSentence(s.id);

  function renderSession(fresh) {
    const el = $("#deck");
    if (!S.queue.length) {
      const practice = Store.practiceCards().length;
      const due = counts();
      const rest = due ? Store.dueTotal() : 0;
      el.innerHTML = `
        <div class="panel center">
          <h2>お疲れさま！ <small>${{ due: "Tagesabfrage erledigt", extra: "Zusatzrunde erledigt", practice: "Fach 1 geübt", leech: "Wackelwörter geübt" }[S.mode]}</small></h2>
          <p>${due ? `<b>${S.done}</b> Karten abgefragt · ${S.good}× gewusst${S.context ? ` · ${S.context}× im Satz verstanden` : ""} · ${S.again}× zurück in Fach 1`
            : S.mode === "leech" ? `${S.done} Durchgänge geübt. Fächer und Fälligkeiten bleiben unverändert.`
            : `${S.done} Durchgänge geübt. Ob die Karten in Fach 2 kommen, entscheidet die Abfrage morgen.`}</p>
          ${S.mode === "due" && Store.gateOpen() ? `<p class="ok-line">Geschichten und neue Wörter sind jetzt freigeschaltet.</p>` : ""}
          ${due && rest && Store.gateOpen() ? `<p class="hint">Noch ${rest} weitere ${rest === 1 ? "Karte ist" : "Karten sind"} fällig – nur wenn du Zeit hast.</p>` : ""}
          <div class="row center">
            ${due ? extraBtn() : ""}
            ${due && practice ? `<button class="secondary" data-act="start-practice">Fach 1 üben · ${practice}</button>` : ""}
            ${due && Store.gateOpen() ? `<button class="secondary" data-goto="library">Zu den Geschichten</button>` : ""}
            <button class="primary" data-act="close">Fertig</button>
          </div>
        </div>`;
      return;
    }
    const card = Store.db.cards.find(c => c.id === S.queue[0]);
    const vid = card.vocabId, v = DICT[vid];
    const box = Scheduler.boxOf(card);
    // Furigana in jedem Fach. Der Beispielsatz erscheint erst auf Wunsch („Satz zeigen“, ohne Übersetzung)
    // oder nach dem Aufdecken – wer ihn gebraucht hat, bekommt „Im Satz verstanden“ als Vorschlag
    const s = sentenceFor(card);
    const showSentence = s && (S.revealed || S.sentence);
    el.innerHTML = `
      <div class="session-top">
        <span class="hint on-page"><b>${MODE_LABEL[S.mode]}</b> · ${S.done} erledigt · ${S.queue.length} übrig</span>
        <button class="link on-page" data-act="end">${counts() ? "Unterbrechen" : "Beenden"}</button>
      </div>
      <div class="panel flash ${S.revealed ? "revealed" : ""}">
        <span class="tag box-tag box4-${box}">Fach ${box} · ${Scheduler.BOX_NAMES[box]}${Store.isLeech(card) ? ` · <span class="leech-tag" title="Wackelwort: so oft zurück in Fach 1 gefallen">↺ ${card.lapseCount}×</span>` : ""}</span>
        <div class="flash-word jp">${wordHtml(vid)}</div>
        ${S.revealed ? `
          <div class="flash-reading"><span class="jp">${v.r}</span> · ${escapeHtml(v.ro || kanaToRomaji(v.r))}</div>
          <div class="flash-meaning">${escapeHtml(v.de)}</div>` : ""}
        ${showSentence ? `<div class="flash-ex">
          <p class="jp">${Content.sentenceHtml(s, { highlight: vid, furigana: true, statusOf: Store.look, tabbable: S.revealed })}</p>
          ${S.revealed && s.de ? `<details class="fold"><summary>Übersetzung</summary><p class="de">${escapeHtml(s.de)}</p></details>` : ""}
        </div>` : ""}
        ${S.revealed && (Store.isLeech(card) || Store.wordNote(vid) || S.noteEdit) ? leechHelp(card, s) : ""}
        <div class="row center">
          <button class="secondary" data-act="say-word">🔊 Wort</button>
          ${showSentence ? `<button class="secondary" data-act="say-sentence">▶ Satz</button>` : ""}${S.revealed && s && !s.fund ? favBtn(s.id, true) : ""}
          ${S.revealed && s && s.fund ? `<button class="secondary" data-fund-item="${escapeHtml(s.fund.id)}">↗ Zum Fundstück</button>` : ""}
          ${S.revealed && s && !s.fund && Store.gateOpen() ? `<button class="secondary" data-open-story="${s.storyId}" data-pos="${s.flatIndex}">↗ Zur Geschichte</button>` : ""}
        </div>
        ${S.revealed && s ? `<p class="hint center">${s.fund ? `Aus ${escapeHtml(Fund.catName(s.fund.cat))} · Fundstück` : `Aus <span class="jp">${storyTitle(s.storyId)}</span> · Szene ${s.sceneIndex + 1}`}</p>` : ""}
        <div class="row center ${S.revealed ? "rate-row" : "reveal-row"}">
          ${S.revealed ? `
            <button class="rate bad" data-act="again">Noch nicht <kbd>1</kbd></button>
            ${canContext(card) ? `<button class="rate ctx ${S.sentence ? "suggest" : ""}" data-act="context" title="Isoliert nicht gewusst, im Satz verstanden: ein Fach zurück (Fach ${box - 1})">↺ Im Satz verstanden <kbd>3</kbd></button>` : ""}
            <button class="rate good" data-act="good">Gewusst <kbd>2</kbd></button>`
            : s && !S.sentence ? `
              <button class="primary big" data-act="show-sentence">Satz zeigen <kbd>Leertaste</kbd></button>
              <button class="secondary big" data-act="reveal">Aufdecken <kbd>Enter</kbd></button>`
            : `<button class="primary big" data-act="reveal">Aufdecken <kbd>Leertaste</kbd></button>`}
        </div>
      </div>`;
    if (fresh) Speech.say(v.say || v.r, 0.85); // Aussprache in jedem Fach automatisch
  }

  // Zwischenschritt: Beispielsatz zeigen (ohne Bedeutung und Übersetzung) und vorlesen
  function showSentenceStep() {
    const card = Store.db.cards.find(c => c.id === S.queue[0]);
    const s = card && sentenceFor(card);
    if (!s) { S.revealed = true; renderSession(false); return; }
    S.sentence = true;
    renderSession(false);
    playSentence(s);
  }

  function rate(rating) {
    const id = S.queue.shift();
    S.done++;
    rating === "good" ? S.good++ : rating === "context" ? S.context++ : S.again++;
    if (counts()) {
      Store.review(id, rating, { furigana: true, autoAudio: true });
    } else {
      // Üben: nicht gewusste Karten kommen nach ein paar anderen nochmal
      Store.practice(id, rating);
      if (rating === "again") S.queue.splice(Math.min(3, S.queue.length), 0, id);
    }
    S.revealed = false;
    S.sentence = false;
    S.noteEdit = false;
    renderSession(true);
  }

  // Nach einer Änderung in den Wortdetails (Merkliste, bekannt) die Markierungen im Satz auffrischen
  document.addEventListener("wordstatus", () => { if (currentView === "deck" && S && S.queue.length && S.revealed) renderSession(false); });

  // Beim Öffnen des Tabs: laufende Einheit fortsetzen, abgeschlossene → Übersicht
  RENDER.deck = () => {
    if (S && S.queue.length) renderSession(false);
    else { S = null; renderOverview(); }
  };

  $("#deck").addEventListener("click", e => {
    // Nach dem Aufdecken: Wort im Beispielsatz antippen → Wortdetails mit „Zur Merkliste“
    const tok = e.target.closest(".flash.revealed .tok[data-k]");
    if (tok) { WordSheet.open(tok.dataset.k, tok.dataset.sid); return; }
    // Übersicht: Fach antippen → Wortliste auf-/zuklappen, Wort antippen → Wortdetails
    const boxBtn = e.target.closest("[data-box]");
    if (boxBtn) {
      const b = Number(boxBtn.dataset.box);
      openBox = openBox === b ? 0 : b;
      renderOverview();
      if (openBox) $("#box-list").scrollIntoView({ behavior: "smooth", block: "nearest" });
      return;
    }
    const bw = e.target.closest(".box-word");
    if (bw) {
      const s = Content.sentence(bw.dataset.sid) || Content.firstSentenceAny(bw.dataset.vid);
      WordSheet.open(bw.dataset.vid, s ? s.id : null);
      return;
    }
    const act = e.target.closest("[data-act]");
    if (!act) return;
    if (act.dataset.act === "close-box") { openBox = 0; renderOverview(); return; }
    const card = S && S.queue.length ? Store.db.cards.find(c => c.id === S.queue[0]) : null;
    switch (act.dataset.act) {
      case "start-due": start("due"); break;
      case "start-extra": start("extra"); break;
      case "start-practice": start("practice"); break;
      case "start-leech": start("leech"); break;
      case "note-edit": S.noteEdit = true; renderSession(false); $("#leech-note").focus(); break;
      case "note-cancel": S.noteEdit = false; renderSession(false); break;
      case "note-save": if (card) Store.setWordNote(card.vocabId, $("#leech-note").value); S.noteEdit = false; renderSession(false); break;
      case "reveal": S.revealed = true; renderSession(false); break;
      case "show-sentence": showSentenceStep(); break;
      case "again": rate("again"); break;
      case "good": rate("good"); break;
      case "context": if (card && canContext(card)) rate("context"); break;
      case "say-word": if (card) Speech.say(DICT[card.vocabId].say || DICT[card.vocabId].r, 0.85); break;
      case "say-sentence": if (card) playSentence(sentenceFor(card)); break;
      case "end": case "close": S = null; renderOverview(); break;
    }
  });

  function onKey(e) {
    if (!S || !S.queue.length) return;
    if (e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    if (e.key === " " && !S.revealed) {
      e.preventDefault();
      const card = Store.db.cards.find(c => c.id === S.queue[0]);
      if (!S.sentence && sentenceFor(card)) showSentenceStep();
      else { S.revealed = true; renderSession(false); }
    }
    else if (e.key === "Enter" && !S.revealed) { e.preventDefault(); S.revealed = true; renderSession(false); }
    else if (S.revealed && e.key === "1") rate("again");
    else if (S.revealed && e.key === "2") rate("good");
    else if (S.revealed && e.key === "3") { const card = Store.db.cards.find(c => c.id === S.queue[0]); if (card && canContext(card)) rate("context"); }
  }
  return { start, onKey };
})();

// ---------- Profil ----------
const TOPICS = ["Märchen", "Mystery", "Alltag", "Kultur", "Natur", "Humor", "Reisen", "Essen"];
RENDER.profile = () => {
  const db = Store.db;
  if (Content.stories.length < Content.catalog.length) Content.loadAll().then(() => currentView === "profile" && RENDER.profile());
  const allVocab = [...new Set(Content.stories.flatMap(s => Content.storyVocab(s.id)))];
  const count = st => allVocab.filter(v => Store.mastery(v) === st).length;
  const good = db.reviews.filter(r => r.rating === "good").length;
  const top = TopWords.summary();   // null, solange die Liste noch lädt
  if (!top) TopWords.load().then(() => currentView === "profile" && RENDER.profile());
  const shadowTotal = (db.shadow && db.shadow.total) || 0;
  // Kachel; mit Ziel klickbar (→)
  const stat = (value, label, goto) => goto
    ? `<button class="stat stat-link" data-goto="${goto}"><b>${value}</b><span>${label}</span><i aria-hidden="true">→</i></button>`
    : `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
  $("#profile").innerHTML = `
    <button class="panel top-tile" data-goto="top">
      <span class="top-tile-head"><b>Top 2000</b><span class="hint">die häufigsten Wörter des Japanischen</span></span>
      ${top ? `<span class="top-tile-num"><b>${top.known}</b> / ${top.total} gefestigt</span>
        <span class="top-bar">${["known", "learning", "saved"].map(k => `<span class="tb-${k}" style="width:${(top[k] / top.total) * 100}%"></span>`).join("")}</span>
        <span class="hint">${top.learning} in der Lernkartei · ${top.saved} auf der Merkliste · ${top.inStories} kommen in deinen Geschichten vor</span>`
        : `<span class="hint">wird geladen …</span>`}
      <i aria-hidden="true">→</i>
    </button>
    <div class="stats">
      ${stat(count("known"), "Wörter gefestigt<br><small>bekannt oder ab Fach 4</small>")}
      ${stat(db.cards.length, "Lernkarten", "deck")}
      ${stat(db.saved.length, "in der Merkliste", "saved")}
      ${stat(count("unknown"), "Wörter in Geschichten noch offen", "library")}
      ${stat(db.reviews.length, `Wiederholungen${db.reviews.length ? ` · ${Math.round((good / db.reviews.length) * 100)} % gewusst` : ""}`, "deck")}
      ${stat(`${Heisig.unlocked}<small> / ${Heisig.TOTAL}</small>`, "Kanji gelernt", "kanji")}
      ${stat(shadowTotal, "Sätze nachgesprochen", "shadow")}
      ${stat(Store.streak(), "Lerntage in Folge")}
    </div>
    <div class="panel">
      <h3>Geschichten</h3>
      <table class="progress-table">${Content.stories.map(s => {
        const p = Store.progress(s.id);
        return `<tr><td class="jp">${s.titleJp}</td><td>${escapeHtml(s.titleDe)}</td><td>${p.listenCount}× gehört</td><td>${p.completedCount}× bis zum Ende</td></tr>`;
      }).join("")}</table>
    </div>
    <div class="panel">
      <h3>Bevorzugte Themen</h3>
      <p class="hint">Wird später genutzt, um neue Geschichten auszuwählen.</p>
      <div class="chips">${TOPICS.map(t => `<button class="chip toggle ${db.prefs.topics.includes(t) ? "on" : ""}" data-topic="${t}">${t}</button>`).join("")}</div>
    </div>
    <div class="panel">
      <h3>Kana üben</h3>
      <div class="row wrap">
        <button class="secondary" data-kana="table">あ Kana-Tabelle</button>
        <button class="secondary" data-kana="quiz">ア Kana-Quiz</button>
        <button class="secondary" data-kana="write">✎ Kana schreiben</button>
      </div>
    </div>
    ${ownStoriesPanel()}
    <div class="panel" id="sync-panel">${syncPanel()}</div>
    <div class="panel" id="offline-panel">${Offline.panel()}</div>
    <div class="panel">
      <h3>Daten</h3>
      <p class="hint">${Sync.config && Sync.config.server
        ? "Dein Lernstand liegt auf dem Server und als Kopie in diesem Browser. Eine geladene Sicherung ersetzt den Stand auf dem Server."
        : "Dein Lernstand wird in diesem Browser gespeichert. Mit einer Sicherung kannst du ihn auf ein anderes Gerät übertragen."}</p>
      <div class="row wrap">
        <button class="secondary" data-act="export">Sicherung herunterladen</button>
        <label class="secondary file-btn">Sicherung laden<input type="file" accept=".json,application/json" id="import-file" hidden></label>
        <button class="secondary danger" data-act="reset">Alles zurücksetzen</button>
        <a class="secondary" href="werkstatt.html">工房 Werkstatt (neue Geschichten)</a>
        <a class="secondary" href="tests.html" target="_blank" rel="noopener">Tests ausführen</a>
      </div>
    </div>
    <p class="hint on-page">Quellen: Häufigkeitsränge aus dem Leeds Internet Corpus (CC BY 2.5) ·
      Kanji-Daten aus KANJIDIC2, EDRDG (CC BY-SA 4.0) · Strichfolgen aus KanjiVG, Ulrich Apel (CC BY-SA 3.0) ·
      Sprachaufnahmen: VOICEVOX:夜語トバリ</p>`;
};
// Abgleich (js/sync.js): Konto auf dem Binjeru-Server oder privates GitHub-Repo
let accountForm = "login";   // Server, abgemeldet: "login" | "register"
function syncPanel() {
  const cfg = Sync.config, st = Sync.state;
  if (Sync.mode === "server") return serverPanel(cfg, st);
  if (!cfg) return `
    <h3>Abgleich über GitHub</h3>
    <p class="hint">Hält den Lernstand auf Handy und Computer gleich. Du brauchst ein <b>privates</b> Repo
      (z. B. binjeru/binjeru-daten) und ein
      <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Fine-grained Token</a>
      mit Zugriff nur auf dieses Repo und der Berechtigung „Contents: Read and write“.
      Das Token bleibt nur in diesem Browser gespeichert.</p>
    <div class="field"><label for="sync-repo">Repo</label>
      <input class="text-input" id="sync-repo" value="binjeru/binjeru-daten" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="field"><label for="sync-token">Token</label>
      <input class="text-input" id="sync-token" type="password" autocomplete="off" placeholder="github_pat_…"></div>
    <div class="row wrap"><button class="primary" data-act="sync-connect">Verbinden</button></div>
    ${st.status === "error" ? `<p class="hint sync-error">${escapeHtml(st.message)}</p>` : ""}`;
  return `
    <h3>Abgleich über GitHub</h3>
    <p class="hint ${st.status === "error" ? "sync-error" : ""}">${escapeHtml(cfg.repo)} · ${syncLine(cfg, st)}</p>
    ${st.conflict ? conflictBox(st.conflict, "auf GitHub", "von GitHub") : `
      <div class="row wrap">
        <button class="secondary" data-act="sync-now">Jetzt abgleichen</button>
        <button class="secondary danger" data-act="sync-off">Trennen</button>
      </div>`}`;
}
function syncLine(cfg, st) {
  const when = cfg.lastSync ? new Date(cfg.lastSync).toLocaleString("de-CH", { dateStyle: "short", timeStyle: "short" }) : "noch nie";
  return {
    busy: "Gleiche ab …",
    ok: `Abgeglichen · zuletzt ${when}`,
    idle: `Zuletzt abgeglichen: ${when}`,
    offline: st.message,
    error: `Fehler: ${escapeHtml(st.message)}`,
    conflict: "Konflikt",
  }[st.status] || "";
}
function conflictBox(c, where, from) {
  const fmt = t => t ? new Date(t).toLocaleString("de-CH", { dateStyle: "short", timeStyle: "short" }) : "unbekannt";
  const n = k => `${k.toLocaleString("de-CH")} Abfragen`;
  const buttons = ["sync-remote", "sync-local"].map(a => `<button class="${(a === "sync-local") === !!c.older ? "primary" : "secondary"}" data-act="${a}">${a === "sync-remote" ? `Stand ${from} übernehmen` : "Diesen Stand hochladen"}</button>`);
  if (c.older && !c.dirty) return `<p class="hint sync-error">${where[0].toUpperCase() + where.slice(1)} liegt ein <b>älterer</b> Stand
      (${n(c.remoteN)}, geändert ${fmt(c.remote.data.updatedAt)}) als hier (${n(c.localN)}, ${fmt(c.local)}) – vielleicht wurde dort eine
      alte Sicherung zurückgespielt. Meist ist „Diesen Stand hochladen“ richtig. Der andere wird überschrieben.</p>
      <div class="row wrap">${buttons[1]}${buttons[0]}</div>`;
  return `<p class="hint sync-error">${where[0].toUpperCase() + where.slice(1)} liegt ein anderer Stand (${n(c.remoteN)}, geändert ${fmt(c.remote.data.updatedAt)}),
      und hier wurde seit dem letzten Abgleich ebenfalls gelernt (${n(c.localN)}, ${fmt(c.local)}). Welcher Stand soll gelten?
      Der andere wird überschrieben.</p>
      <div class="row wrap">
        ${buttons.join("\n        ")}
      </div>`;
}
// Server-Modus: Konto anmelden/erstellen bzw. Abgleich, Passwort, alte Daten aus GitHub
function serverPanel(cfg, st) {
  if (!cfg) {
    const reg = accountForm === "register";
    return `
    <h3>Konto &amp; Abgleich</h3>
    <p class="hint">Mit einem Konto liegt dein Lernstand auf dem Server und ist auf jedem Gerät gleich. Ohne Konto bleibt er nur in diesem Browser.</p>
    <form id="account-form" autocomplete="on">
      <div class="field"><label for="acc-user">Benutzername</label>
        <input class="text-input" id="acc-user" name="username" autocomplete="username" autocapitalize="off" spellcheck="false" required></div>
      <div class="field"><label for="acc-pass">Passwort</label>
        <input class="text-input" id="acc-pass" name="password" type="password" autocomplete="${reg ? "new-password" : "current-password"}" required></div>
      ${reg ? `<div class="field"><label for="acc-pass2">Passwort wiederholen</label>
        <input class="text-input" id="acc-pass2" type="password" autocomplete="new-password" required></div>` : ""}
      <div class="row wrap">
        <button class="primary" type="submit">${reg ? "Konto erstellen" : "Anmelden"}</button>
        <button class="secondary" type="button" data-act="acc-toggle">${reg ? "Ich habe schon ein Konto" : "Konto erstellen"}</button>
      </div>
    </form>
    ${st.status === "error" && st.message ? `<p class="hint sync-error">${escapeHtml(st.message)}</p>` : ""}`;
  }
  return `
    <h3>Konto &amp; Abgleich</h3>
    <p class="hint ${st.status === "error" ? "sync-error" : ""}">Angemeldet als <b>${escapeHtml(cfg.username)}</b> · ${syncLine(cfg, st)}</p>
    ${st.conflict ? conflictBox(st.conflict, "auf dem Server", "vom Server") : `
      <div class="row wrap">
        <button class="secondary" data-act="sync-now">Jetzt abgleichen</button>
        <button class="secondary" data-act="acc-logout">Abmelden</button>
      </div>`}
    <details>
      <summary>Passwort ändern</summary>
      <form id="password-form">
        <input type="text" autocomplete="username" value="${escapeHtml(cfg.username)}" hidden>
        <div class="field"><label for="pw-old">Altes Passwort</label>
          <input class="text-input" id="pw-old" type="password" autocomplete="current-password" required></div>
        <div class="field"><label for="pw-new">Neues Passwort</label>
          <input class="text-input" id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div>
        <div class="row wrap"><button class="secondary" type="submit">Passwort ändern</button></div>
      </form>
    </details>
    <details>
      <summary>Alte Daten aus GitHub übernehmen</summary>
      <p class="hint">Holt Lernstand, eigene Geschichten und Kanji-Vorschläge aus deinem früheren privaten Daten-Repo
        auf den Server. Das Token wird nur dafür gebraucht und nicht gespeichert.</p>
      <div class="field"><label for="gh-repo">Repo</label>
        <input class="text-input" id="gh-repo" value="binjeru/binjeru-daten" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="field"><label for="gh-token">Token</label>
        <input class="text-input" id="gh-token" type="password" autocomplete="off" placeholder="github_pat_…"></div>
      <div class="row wrap"><button class="secondary" data-act="gh-import">Übernehmen</button></div>
    </details>`;
}
// Eigene Geschichten: nach jedem erfolgreichen Abgleich nachsehen (höchstens einmal pro Minute)
OwnStories.onChange(() => {
  if (["library", "today", "profile"].includes(currentView)) showView(currentView);
});
function ownStoriesPanel() {
  const list = OwnStories.list;
  if (!list.length) return "";
  return `
    <div class="panel">
      <h3>Eigene Geschichten</h3>
      <p class="hint">Mit der Werkstatt erstellt, privat ${Sync.config && Sync.config.server ? "auf dem Server" : `in ${escapeHtml(Sync.config ? Sync.config.repo : "deinem Daten-Repo")}`} gespeichert.</p>
      <ul class="own-list">${list.map(m => `
        <li>${levelBadge(m.level)} <span class="jp">${escapeHtml(m.titleJp)}</span> <small>${escapeHtml(m.titleDe)}</small>
          <button class="icon-btn" data-del-story="${escapeHtml(m.id)}" title="Geschichte löschen">×</button></li>`).join("")}</ul>
    </div>`;
}
async function deleteOwnStory(id) {
  const m = Content.meta(id);
  // Wörter in Lernkartei oder Merkliste brauchen ihre Geschichte (Bedeutung, Beispielsatz)
  const refs = [...Store.db.cards, ...Store.db.saved].filter(x => Content.storyIdOf(x.sentenceId) === id).length;
  if (refs) { toast(`Geht nicht: ${refs} ${refs === 1 ? "Wort" : "Wörter"} in Lernkartei/Merkliste ${refs === 1 ? "stammt" : "stammen"} aus dieser Geschichte.`); return; }
  await Sync.ready;
  if (!Sync.config) { toast(Sync.mode === "server" ? "Zum Löschen bitte zuerst im Profil anmelden." : "Zum Löschen bitte zuerst den Abgleich über GitHub einrichten."); return; }
  if (!confirm(`„${m.titleJp}“ auf allen Geräten löschen?`)) return;
  try {
    await OwnStories.remove(id);
    delete Store.db.progress[id];
    if (Store.db.currentStoryId === id) Store.db.currentStoryId = null;
    Store.persist();
    toast("Geschichte gelöscht");
  } catch (err) { toast(`Löschen fehlgeschlagen: ${err.message}`); }
}

// Kanji-Vorschläge (privates Daten-Repo): nach dem Laden die Kanji-Ansicht auffrischen
KanjiSuggest.onChange(() => { if (currentView === "kanji") RENDER.kanji(); });

// Einmalige Übernahmen – erst auf dem abgeglichenen Stand, damit nichts auf einem veralteten lokalen Stand
// landet; ohne Abgleich, sobald hier schon gelernt wurde:
//   • Papierkarten (data/papierkarten.js) als gewusst markieren
//   • Shadowing-Sätze, die eine Geschichte vorschlägt (shadow: true), als Favoriten markieren
function runImports() {
  if (typeof PAPER_CARDS !== "undefined" && !Store.imported("papier")) {
    const res = Store.importKnown(PAPER_CARDS, "papier");
    if (res) {
      toast(`Papierkarten: ${res.fresh} Wörter neu als gewusst markiert${res.marked > res.fresh ? `, ${res.marked - res.fresh} bestätigt` : ""}`);
      if (["today", "deck", "profile"].includes(currentView)) showView(currentView);
    }
  }
  const todo = Content.catalog.filter(m => m.shadow && !Store.imported(`fav:${m.id}`));
  if (!todo.length) return;
  Content.ensure(todo.map(m => m.id)).then(() => {
    for (const m of todo) {
      const st = Content.story(m.id);
      const sids = st ? st.flat.filter(s => s.shadow).map(s => s.id) : [];
      if (!sids.length || Store.imported(`fav:${m.id}`)) continue;
      const n = Store.importFavs(sids, `fav:${m.id}`);
      if (n) toast(`${n} Sätze aus „${m.titleJp}“ als Shadowing-Favoriten markiert`);
    }
  }).catch(err => console.warn(err));
}
Sync.ready.then(() => { if (Sync.state.status === "off" && Store.db.reviews.length) runImports(); });

Sync.onUpdate((st, what) => {
  if (st.status === "ok") {
    runImports();
    OwnStories.refresh().catch(err => console.warn(err));
    KanjiSuggest.refresh().catch(err => console.warn(err));
  }
  if (what === "imported") {
    toast(Sync.mode === "server" ? "Lernstand vom Server übernommen" : "Lernstand von GitHub übernommen");
    // Laufende Geschichte oder Abfrage nicht unterbrechen
    if (!["player", "check", "kana"].includes(currentView)) showView(currentView);
    return;
  }
  if (st.status === "conflict") toast("Abgleich: Konflikt – bitte im Profil entscheiden");
  const panel = $("#sync-panel");
  if (panel && currentView === "profile" && !panel.contains(document.activeElement)) panel.innerHTML = syncPanel();
});

$("#profile").addEventListener("click", e => {
  const t = e.target.closest("[data-topic]");
  if (t) {
    const topics = Store.db.prefs.topics;
    const i = topics.indexOf(t.dataset.topic);
    i >= 0 ? topics.splice(i, 1) : topics.push(t.dataset.topic);
    Store.persist();
    t.classList.toggle("on", i < 0);
    return;
  }
  const del = e.target.closest("[data-del-story]");
  if (del) { deleteOwnStory(del.dataset.delStory); return; }
  const k = e.target.closest("[data-kana]");
  if (k) { showView("kana"); KanaPractice.mode(k.dataset.kana); return; }
  const act = e.target.closest("[data-act]");
  if (!act) return;
  if (act.dataset.act === "sync-connect") {
    act.disabled = true;
    Sync.connect($("#sync-repo").value, $("#sync-token").value)
      .then(() => { toast("Mit GitHub verbunden"); RENDER.profile(); })
      .catch(err => { toast(err.message); act.disabled = false; });
  } else if (act.dataset.act === "sync-now") {
    act.disabled = true;
    Sync.now()
      .then(() => {
        if (Sync.state.status === "error") throw new Error(Sync.state.message);
        return Promise.all([OwnStories.refresh(true), KanjiSuggest.refresh(true)]).then(([a, b]) => a || b);
      })
      .then(any => toast(any ? "Abgeglichen – Neues geladen" : "Abgeglichen ✓"))
      .catch(err => toast(`Abgleich fehlgeschlagen: ${err.message}`))
      .finally(() => { act.disabled = false; if (currentView === "profile") RENDER.profile(); });
  } else if (act.dataset.act === "sync-off") {
    if (!confirm("Abgleich trennen? Das Token wird aus diesem Browser gelöscht; der Lernstand bleibt hier und auf GitHub erhalten.")) return;
    Sync.disconnect();
    RENDER.profile();
  } else if (act.dataset.act === "acc-toggle") {
    accountForm = accountForm === "login" ? "register" : "login";
    $("#sync-panel").innerHTML = syncPanel();
    $("#acc-user").focus();
  } else if (act.dataset.act === "acc-logout") {
    // Gemeinsam genutzter Computer: auf Wunsch auch den Lernstand aus diesem Browser löschen
    const clear = confirm("Abmelden. Soll der Lernstand zusätzlich aus diesem Browser gelöscht werden?\n\nOK = löschen (z. B. fremder Computer) · Abbrechen = hier behalten");
    act.disabled = true;
    Sync.logout()
      .then(() => {
        if (!clear) { toast("Abgemeldet"); RENDER.profile(); return; }
        for (const k of ["monogatari-v1", "binjeru-sync-server", "binjeru-eigene-geschichten", "binjeru-kanji-vorschlaege", "binjeru-werkstatt"]) {
          try { localStorage.removeItem(k); } catch { /* egal */ }
        }
        location.reload();
      })
      .catch(err => { toast(err.message); act.disabled = false; });
  } else if (act.dataset.act === "gh-import") {
    act.disabled = true;
    toast("Hole Daten aus GitHub …");
    Sync.importFromGitHub($("#gh-repo").value, $("#gh-token").value,
      () => confirm("Auf dem Server liegt schon ein Lernstand bzw. Geschichten. Mit den Daten aus GitHub überschreiben?"))
      .then(async res => {
        if (!res) return;
        await Promise.all([OwnStories.refresh(true), KanjiSuggest.refresh(true)]).catch(err => console.warn(err));
        const parts = [res.lernstand && "Lernstand", res.stories && `${res.stories} ${res.stories === 1 ? "Geschichte" : "Geschichten"}`, res.kanji && "Kanji-Vorschläge"].filter(Boolean);
        toast(`Übernommen: ${parts.join(", ")}`);
      })
      .catch(err => toast(`Übernehmen fehlgeschlagen: ${err.message}`))
      .finally(() => { if (currentView === "profile") RENDER.profile(); });
  } else if (act.dataset.act === "sync-remote" || act.dataset.act === "sync-local") {
    Sync.resolve(act.dataset.act === "sync-remote" ? "remote" : "local").then(() => RENDER.profile());
  } else if (act.dataset.act === "export") {
    downloadBackup();
  } else if (act.dataset.act === "reset") {
    if (!confirm("Wirklich den gesamten Lernstand löschen (Merkliste, Lernkartei, Kanji, Fortschritt)?")) return;
    Store.reset();
    RENDER.profile();
    toast("Lernstand zurückgesetzt");
  }
});
$("#profile").addEventListener("change", e => {
  if (e.target.id !== "import-file" || !e.target.files[0]) return;
  e.target.files[0].text().then(text => {
    try { Store.importJson(text); }
    catch (err) { toast(`Laden fehlgeschlagen: ${err.message}`); return; }
    RENDER.profile();
    // Server: die gewählte Sicherung ersetzt den Stand auf dem Server (bewusste Wahl, keine Konfliktfrage)
    if (!(Sync.config && Sync.config.server)) { toast("Sicherung geladen"); return; }
    Sync.replaceRemote()
      .then(() => toast("Sicherung geladen und auf dem Server gespeichert"))
      .catch(err => toast(`Sicherung geladen, aber nicht auf dem Server gespeichert: ${err.message}`))
      .finally(() => { if (currentView === "profile") RENDER.profile(); });
  });
});
function downloadBackup() {
  const blob = new Blob([Store.exportJson()], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `binjeru-sicherung-${todayStr()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Server-Konto: Anmelden/Konto erstellen, Passwort ändern
$("#profile").addEventListener("submit", e => {
  const form = e.target;
  if (!["account-form", "password-form"].includes(form.id)) return;
  e.preventDefault();
  const btn = form.querySelector("[type=submit]");
  let job;
  if (form.id === "account-form") {
    const user = $("#acc-user").value, pass = $("#acc-pass").value;
    if (accountForm === "register" && pass !== $("#acc-pass2").value) { toast("Die Passwörter stimmen nicht überein"); return; }
    // Ein anderes Konto ersetzt den Lernstand in diesem Browser: Ungesichertes des bisherigen Kontos erst sichern
    const prev = Sync.unsavedOwner(user);
    if (prev && confirm(`Auf diesem Gerät liegt ein nicht gesicherter Lernstand von ${prev}. Erst als Sicherung herunterladen?`)) downloadBackup();
    job = (accountForm === "register" ? Sync.register(user, pass) : Sync.login(user, pass))
      .then(() => { accountForm = "login"; toast(`Angemeldet als ${Sync.config ? Sync.config.username : user}`); });
  } else {
    job = Sync.changePassword($("#pw-old").value, $("#pw-new").value).then(() => toast("Passwort geändert"));
  }
  btn.disabled = true;
  job.then(() => { if (currentView === "profile") RENDER.profile(); })
    .catch(err => { toast(err.message); btn.disabled = false; });
});

RENDER.kana = () => KanaPractice.refresh();
RENDER.kanji = () => KanjiView.render();
RENDER.shadow = () => Shadow.render();
RENDER.top = () => TopWords.render();
RENDER.reading = () => ReadCheck.render();
RENDER.listen = () => Listen.open();
RENDER.fund = () => Fund.open();

// ---------- Tastatur ----------
document.addEventListener("keydown", e => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (WordSheet.isOpen) { if (e.key === "Escape") WordSheet.close(); return; }
  if (currentView === "player") Player.onKey(e);
  else if (currentView === "check") Check.onKey(e);
  else if (currentView === "deck") Deck.onKey(e);
  else if (currentView === "kana") KanaPractice.onKey(e);
  else if (currentView === "kanji") KanjiView.onKey(e);
  else if (currentView === "shadow") Shadow.onKey(e);
  else if (currentView === "reading") ReadCheck.onKey(e);
  else if (currentView === "listen") Listen.onKey(e);
  else if (currentView === "fund") Fund.onKey(e);
});

// ---------- Start ----------
// Nur die Geschichten laden, die der Lernstand gerade braucht (aktuelle Geschichte, Karten, Merkliste)
// Kanji statt Kana in Sätzen (Einstellung im Player, standardmässig an)
Content.setKanjiMode(Store.db.prefs.kanji !== false);
Content.ensure([
  Store.db.currentStoryId || Content.catalog[0].id,
  ...Store.db.cards.map(c => Content.storyIdOf(c.sentenceId)),
  ...Store.db.saved.map(s => Content.storyIdOf(s.sentenceId)),
]).then(() => { showView("today"); Sync.start(); });
