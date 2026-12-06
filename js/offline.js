"use strict";
// Offline lernen: lädt die ganze App (Geschichten, Töne, Bilder, Kanji-Striche) in die Reserve des
// Service Workers (sw.js), bittet den Browser, den Lernstand nicht von sich aus zu löschen, und zeigt
// in der Kopfzeile, wenn Gelerntes noch nicht auf dem Server bzw. bei GitHub liegt.

const Offline = (() => {
  const CACHE = "binjeru";                 // wie in sw.js
  const KEY = "binjeru-offline";           // { at, count, failed } des letzten Speicherns (nur dieses Gerät)
  const PARALLEL = 6;
  const supported = "caches" in window && "serviceWorker" in navigator && location.protocol.startsWith("http");
  let progress = null;                     // { done, total } während des Speicherns

  const last = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };

  async function fileList() {
    const list = new Set();
    const add = path => {
      const u = new URL(path, location.href);
      u.hash = "";
      if (u.origin === location.origin) list.add(u.href);
    };
    add(location.href); add("./");
    $$("script[src], link[rel=stylesheet][href]").forEach(el => add(el.src || el.href));
    add("data/top2000.js");
    KanjiStrokes.files(Heisig.TOTAL).forEach(add);
    KanaWrite.images().forEach(add);
    for (const m of Content.catalog) {
      if (m.own) continue;                 // eigene Geschichten liegen schon im Browser
      add(`data/stories/${m.id}.js`);
      if (m.art) add(m.art.src);
      if (!m.audio) continue;
      const res = await fetch(`${m.audio.path}manifest.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`Tonliste von ${m.titleJp} nicht gefunden`);
      Object.keys(await res.json()).forEach(id => add(`${m.audio.path}${id}.mp3`));
    }
    return [...list];
  }

  async function save(onProgress) {
    if (progress) return null;
    progress = { done: 0, total: 0 };
    try {
      const cache = await caches.open(CACHE);
      const list = await fileList();
      let failed = 0;
      progress.total = list.length;
      onProgress(progress);
      const worker = async () => {
        for (let url; (url = list.pop());) {
          try {
            const res = await fetch(url, { cache: "no-cache", credentials: "same-origin" });
            if (!res.ok) throw new Error(String(res.status));
            await cache.put(url, res);
          } catch { failed++; }
          progress.done++;
          onProgress(progress);
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      const result = { at: Date.now(), count: progress.total - failed, failed };
      try { localStorage.setItem(KEY, JSON.stringify(result)); } catch { /* privat */ }
      keep();
      return result;
    } finally { progress = null; }
  }

  // Dauerhaft speichern: der Browser räumt den Lernstand dann bei Platzmangel nicht weg
  function keep() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  const label = () => (progress ? `Speichere … ${progress.done}/${progress.total || "?"}` : "Alles offline speichern");
  function panel() {
    const l = last();
    return `
      <h3>Offline lernen</h3>
      <p class="hint">Ist der Server oder das Netz weg, lernst du einfach weiter; abgeglichen wird später.
        Speichere hier alle Geschichten, Töne und Kanji-Striche auf diesem Gerät (rund 13 MB) – nach neuen Geschichten erneut.</p>
      ${supported ? `
        <div class="row wrap"><button class="secondary" data-act="offline-save" ${progress ? "disabled" : ""}>${label()}</button></div>
        ${l ? `<p class="hint ${l.failed ? "sync-error" : ""}">Zuletzt gespeichert: ${new Date(l.at).toLocaleString("de-CH", { dateStyle: "short", timeStyle: "short" })} · ${l.count} Dateien${l.failed ? ` · ${l.failed} fehlgeschlagen, bitte wiederholen` : ""}</p>` : ""}`
        : `<p class="hint sync-error">Auf dieser Adresse nicht möglich: Der Browser verlangt dafür eine https-Adresse.</p>`}`;
  }
  function refresh() {
    const el = $("#offline-panel");
    if (!el) return;
    const btn = $('[data-act="offline-save"]', el);
    if (progress && btn) { btn.disabled = true; btn.textContent = label(); }
    else el.innerHTML = panel();
  }
  $("#profile").addEventListener("click", e => {
    if (!e.target.closest('[data-act="offline-save"]')) return;
    save(refresh)
      .then(r => { if (r) toast(r.failed ? `${r.failed} Dateien fehlen noch – bitte wiederholen` : "Alles offline gespeichert ✓"); })
      .catch(err => toast(`Offline speichern fehlgeschlagen: ${err.message}`))
      .finally(refresh);
  });

  // Kopfzeile: Gelerntes ist noch nicht abgeglichen
  const chip = $("#sync-chip");
  function updateChip(st) {
    if (st.status === "busy") return;      // während des Versuchs unverändert lassen
    const stuck = ["error", "offline", "off"].includes(st.status) && Sync.unsaved > 0;
    chip.hidden = !(st.conflict || stuck);
    chip.textContent = st.conflict ? "⚠ Abgleich entscheiden" : "⇡ noch nicht gesichert";
    chip.title = st.conflict ? "Zwei verschiedene Stände – bitte im Profil entscheiden"
      : `${st.message || "Nicht angemeldet"}. Dein Lernstand liegt sicher in diesem Browser und wird später abgeglichen.`;
  }
  Sync.onUpdate(updateChip);
  chip.addEventListener("click", () => {
    showView("profile");
    const el = $("#sync-panel");
    if (el) el.scrollIntoView({ block: "start" });
  });

  if (Store.db.cards.length || Store.db.heisig.cards.length) keep();

  return { panel, save, fileList };
})();
