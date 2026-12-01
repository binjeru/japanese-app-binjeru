"use strict";
// Abgleich des Lernstands – über eines von zwei Backends, beim Laden der Seite gewählt:
//   Server: Die App läuft auf dem Binjeru-Server (server/). Wer ein Konto hat und angemeldet ist,
//           gleicht über /api/files ab. Ohne Anmeldung arbeitet die App rein lokal wie bisher.
//   GitHub: Die App läuft ohne Server (GitHub Pages). Abgleich über ein privates GitHub-Repo
//           (z. B. binjeru/binjeru-daten) mit einem fein granularen Token (nur dieses Repo,
//           Contents: Lesen und Schreiben).
// Erkennung: GET api/me → 200 {username} angemeldet, 401 abgemeldet (beides Server), alles andere GitHub.
// Beide Backends speichern dieselben Dateien: lernstand.json, geschichten/<id>.json, kanji-vorschlaege.json.
// Einstellungen liegen nur in diesem Browser, je Backend unter einem eigenen localStorage-Schlüssel,
// und sind deshalb nie Teil einer Sicherung.
//
// Ablauf: Beim Start, beim Zurückkehren in die App und einige Sekunden nach jeder Änderung
// wird verglichen. „sha“ ist die Prüfsumme des zuletzt abgeglichenen Stands, „rev“ zählt
// lokale Änderungen (keine Zeitstempel, damit abweichende Geräteuhren nichts durcheinanderbringen):
//   nur hier geändert      → hochladen
//   nur entfernt geändert  → übernehmen
//   beides                 → Konflikt, die Person entscheidet im Profil

const Sync = (() => {
  const KEY = "binjeru-sync";               // GitHub: { repo, token, sha, rev, syncedRev, lastSync }
  const KEY_SERVER = "binjeru-sync-server"; // Server: { owner, sha, rev, syncedRev, lastSync }
  const FILE = "lernstand.json";
  const KANJI = "kanji-vorschlaege.json";
  const API = "https://api.github.com";
  const DELAY = 4000;
  const RETRY = 60000;                      // nach einem Serverausfall von selbst wieder versuchen
  const TIMEOUT = 60000;                    // hängende Serveranfragen abbrechen

  let mode = null;   // "github" | "server", sobald `ready` erfüllt ist
  let user = null;   // Server: angemeldeter Benutzername, sonst null
  let cfg = null;
  let state = { status: "off", message: "", conflict: null };
  let timer = null, running = null, again = false, pending = false;
  const listeners = [];

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function save() {
    if (typeof Store === "undefined") return;   // Werkstatt: kein Lernstand, nichts festhalten
    const key = mode === "server" ? KEY_SERVER : KEY;
    try { cfg ? localStorage.setItem(key, JSON.stringify(cfg)) : localStorage.removeItem(key); } catch { /* privat */ }
  }
  function set(status, message = "") {
    state.status = status; state.message = message;
    listeners.forEach(fn => fn(state));
  }
  // Abgleich läuft: GitHub verbunden bzw. auf dem Server angemeldet
  const active = () => !!cfg && (mode === "github" || !!user);
  const hasLocal = () => typeof Store !== "undefined" && !isEmpty(Store.db);

  // ---------- Base64 für UTF-8 (auch für große Dateien) ----------
  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function decode(b64) {
    const bin = atob(b64.replace(/\s/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ---------- Backend GitHub ----------
  async function api(path, opts = {}, c = cfg) {
    const res = await fetch(`${API}${path}`, {
      ...opts,
      cache: "no-store",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${c.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = new Error(
        res.status === 401 ? "Token ungültig oder abgelaufen" :
        res.status === 403 ? "Keine Berechtigung (Token braucht „Contents: Read and write“ für dieses Repo)" :
        `GitHub antwortet mit Fehler ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }
  const gitHub = c => ({
    async get(path) {
      const file = await api(`/repos/${c.repo}/contents/${path}`, {}, c);
      if (!file) return null;
      // Dateien über 1 MB liefert die Contents-API ohne Inhalt; dann über die Blob-API holen
      const b64 = file.content || (await api(`/repos/${c.repo}/git/blobs/${file.sha}`, {}, c)).content;
      return { text: decode(b64), sha: file.sha };
    },
    async put(path, text, message, sha = null) {
      const body = { message, content: encode(text) };
      if (sha) body.sha = sha;
      return (await api(`/repos/${c.repo}/contents/${path}`, { method: "PUT", body: JSON.stringify(body) }, c)).content.sha;
    },
    async del(path, sha, message) {
      await api(`/repos/${c.repo}/contents/${path}`, { method: "DELETE", body: JSON.stringify({ message, sha }) }, c);
    },
    async list(dir) {
      const res = await api(`/repos/${c.repo}/contents/${dir}`, {}, c);
      return Array.isArray(res) ? res : [];
    },
  });

  // ---------- Backend Server ----------
  // Pfade relativ zur Seite, damit die App auch unter einem Unterpfad läuft.
  // Content-Type: application/json bei jedem Schreibzugriff verlangt der Server (CSRF-Schutz).
  async function srv(method, path, body) {
    let res;
    try {
      res = await fetch(`api/${path}`, {
        method, cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(TIMEOUT),
        ...(method !== "GET" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) } : {}),
      });
    } catch { throw new Error("Server nicht erreichbar"); }
    if (res.status === 204) return null;
    let data;
    try { data = await res.json(); } catch { throw new Error(`Server antwortet unerwartet (${res.status})`); }
    if (res.ok) return data;
    if (res.status === 404 && method === "GET") return null;
    const err = new Error(data.error || `Server antwortet mit Fehler ${res.status}`);
    err.status = res.status;
    throw err;
  }
  // Dateizugriffe: 401 heisst, die Sitzung ist abgelaufen → abgemeldet, das Profil zeigt die Anmeldung.
  // Der Abgleichsstand (rev/sha) bleibt, damit Änderungen bis zur nächsten Anmeldung mitgezählt werden.
  async function files(method, path, body) {
    try { return await srv(method, path, body); }
    catch (err) {
      if (err.status === 401 && user) { user = null; state.conflict = null; err.message = "Abgemeldet – bitte im Profil neu anmelden"; set("off"); }
      throw err;
    }
  }
  const enc = p => p.split("/").map(encodeURIComponent).join("/");
  const server = {
    get: path => files("GET", `files/${enc(path)}`),
    put: async (path, text, message, sha = null) => (await files("PUT", `files/${enc(path)}`, { text, sha })).sha,
    del: async (path, sha) => { await files("DELETE", `files/${enc(path)}`, { sha }); },
    list: async dir => (await files("GET", `files?dir=${encodeURIComponent(dir)}`)) || [],
  };

  // ---------- Dateien (auch für eigene Geschichten und Kanji-Vorschläge) ----------
  const backend = () => mode === "server" ? server : gitHub(cfg);
  const call = name => async (...args) => {
    await ready;
    if (!active()) throw new Error(mode === "server" ? "Bitte zuerst im Profil anmelden" : "Der Abgleich über GitHub ist nicht eingerichtet (Profil der App)");
    return backend()[name](...args);
  };
  const fileApi = { get: call("get"), put: call("put"), del: call("del"), list: call("list") };

  // Liest lernstand.json → { data, text, sha } oder null, wenn es die Datei noch nicht gibt
  async function fetchRemote() {
    const file = await backend().get(FILE);
    return file && { data: JSON.parse(file.text), text: file.text, sha: file.sha };
  }

  async function upload(sha) {
    const db = Store.db;
    const rev = cfg.rev;
    cfg.sha = await backend().put(FILE, Store.exportJson(true), `Lernstand ${new Date(db.updatedAt || Date.now()).toLocaleString("de-CH")}`, sha);
    cfg.syncedRev = rev;
    cfg.lastSync = Date.now();
    delete cfg.foreign;
    save();
  }

  // Vor dem Übernehmen eines fremden Lernstands laufen diese Schritte (z. B. eigene Geschichten
  // holen, damit Karten aus neuen Geschichten ihre Wörter finden)
  const beforeAdopt = [];
  async function adopt(remote) {
    for (const fn of beforeAdopt) { try { await fn(); } catch (err) { console.warn(err); } }
    Store.importJson(remote.text, true);
    cfg.sha = remote.sha;
    cfg.syncedRev = cfg.rev;
    cfg.lastSync = Date.now();
    delete cfg.foreign;
    save();
    listeners.forEach(fn => fn(state, "imported"));
  }

  // Hat der entfernte Stand weniger Abfragen als dieser (die Protokolle wachsen nur) oder ist er deutlich
  // früher geändert, wurde dort vermutlich eine alte Sicherung zurückgespielt
  const reviewsOf = d => ((d.reviews || []).length) + (((d.heisig || {}).reviews || []).length);
  function looksOlder(remote, local) {
    return reviewsOf(remote) < reviewsOf(local) || (remote.updatedAt || 0) < (local.updatedAt || 0) - 10 * 60000;
  }
  const conflict = (remote, dirty) => {
    state.conflict = { remote, local: Store.db.updatedAt, dirty, older: looksOlder(remote.data, Store.db),
      remoteN: reviewsOf(remote.data), localN: reviewsOf(Store.db) };
    set("conflict");
  };

  // ---------- Abgleich ----------
  async function run() {
    if (!active() || state.conflict) return;
    if (!navigator.onLine) { set("offline", "Offline – wird später abgeglichen"); return; }
    set("busy");
    try {
      const remote = await fetchRemote();
      const dirty = cfg.rev > cfg.syncedRev;
      const remoteChanged = remote && remote.sha !== cfg.sha;
      if (!remote) {
        // Lokaler Stand gehört einem anderen Konto (siehe signedIn) → nicht in dieses Konto hochladen
        if (cfg.foreign) Store.reset();
        await upload(null);
      }
      else if (remoteChanged && !dirty) {
        // Nie stillschweigend auf einen älteren Stand zurückfallen (ausser der lokale gehört einem anderen Konto)
        if (cfg.sha && !cfg.foreign && looksOlder(remote.data, Store.db)) { conflict(remote, false); return; }
        await adopt(remote);
      }
      else if (remoteChanged && dirty) {
        // Erster Abgleich auf einem Gerät ohne eigenen Lernstand: einfach übernehmen
        if (!cfg.sha && isEmpty(Store.db)) await adopt(remote);
        else { conflict(remote, true); return; }
      } else if (dirty) await upload(remote.sha);
      // Auch ohne Änderung gilt: eben erfolgreich nachgesehen
      cfg.lastSync = Date.now();
      save();
      set("ok");
    } catch (err) {
      if (err.status === 409 || err.status === 422) again = true;   // Datei wurde zwischendurch geändert
      if (active()) {
        set("error", err.message);
        if (!err.status || err.status >= 500) { clearTimeout(timer); timer = setTimeout(now, RETRY); }
      }
    }
  }
  function isEmpty(db) {
    return !db.cards.length && !db.saved.length && !db.reviews.length && !Object.keys(db.userVocab).length &&
      !db.heisig.cards.length && !Object.keys(db.heisig.frames).length;
  }

  function now() {
    if (!active()) return Promise.resolve();
    clearTimeout(timer); timer = null;
    if (running) { again = true; return running; }
    running = run().finally(() => {
      running = null;
      if (again) { again = false; now(); }
    });
    return running;
  }
  // Wie now(), aber für einen eigenen Schritt, der nicht neben einem Abgleich laufen darf
  async function exclusive(fn) {
    await ready;
    while (running) await running.catch(() => {});
    clearTimeout(timer); timer = null;
    running = fn().finally(() => {
      running = null;
      if (again) { again = false; now(); }
    });
    return running;
  }
  function changed() {
    if (!mode) { pending = true; return; }
    // Zählt auch, während die Sitzung abgelaufen ist (cfg bleibt), nicht aber nach dem Abmelden
    if (!cfg || cfg.rev == null) return;
    cfg.rev++;
    save();
    schedule();
  }
  function schedule() {
    if (!active() || state.conflict) return;
    clearTimeout(timer);
    timer = setTimeout(now, DELAY);
  }

  // Konflikt auflösen: "remote" = entfernten Stand übernehmen, "local" = diesen Stand hochladen
  async function resolve(choice) {
    const c = state.conflict;
    if (!c) return;
    state.conflict = null;
    set("busy");
    try {
      if (choice === "remote") await adopt(c.remote);
      else await upload((await fetchRemote())?.sha);
      set("ok");
    } catch (err) { set("error", err.message); }
  }

  // Den lokalen Stand bewusst über den entfernten legen (z. B. nach „Sicherung laden“): ohne Konfliktfrage
  function replaceRemote() {
    return exclusive(async () => {
      if (!active()) throw new Error("Nicht angemeldet");
      state.conflict = null;
      set("busy");
      try {
        await upload((await fetchRemote())?.sha ?? null);
        set("ok");
      } catch (err) { set("error", err.message); throw err; }
    });
  }

  // ---------- GitHub verbinden ----------
  // Prüft Repo und Token; öffentliche Repos werden abgelehnt (Lernstand enthält eigene
  // Heisig-Geschichten und Schlüsselwörter, die nicht öffentlich sein dürfen)
  async function checkRepo(repo, token) {
    repo = repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, "");
    token = token.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Repo bitte als „besitzer/name“ angeben");
    if (!token) throw new Error("Bitte ein Token eingeben");
    const info = await api(`/repos/${repo}`, {}, { token });
    if (!info) throw new Error("Repo nicht gefunden – oder das Token hat keinen Zugriff darauf");
    if (!info.private) throw new Error("Das Repo ist öffentlich. Bitte ein privates Repo verwenden.");
    return { repo, token };
  }
  async function connect(repo, token) {
    const c = await checkRepo(repo, token);
    // Ein vorhandener Lernstand zählt als lokale Änderung, damit er nicht stillschweigend überschrieben wird
    cfg = { ...c, sha: null, rev: hasLocal() ? 1 : 0, syncedRev: 0, lastSync: 0 };
    save();
    state.conflict = null;
    return now();
  }
  function disconnect() {
    clearTimeout(timer);
    cfg = null; state.conflict = null;
    save();
    set("off");
  }

  // ---------- Server-Konto ----------
  // Nach der Anmeldung den Abgleichsstand für dieses Konto bestimmen. „owner“ merkt sich, wessen
  // Lernstand gerade in diesem Browser liegt (bleibt auch nach dem Abmelden).
  //   gleiches Konto           → weitermachen, wo es aufgehört hat
  //   noch kein Konto bekannt  → lokaler Stand zählt als Änderung (rev 1): leeres Konto bekommt ihn,
  //                              hat das Konto schon Daten, entscheidet die Person (Konflikt)
  //   anderes Konto            → lokaler Stand gehört jemand anderem und wird nie in dieses Konto
  //                              hochgeladen: Hat das Konto Daten, werden sie übernommen; ist es leer,
  //                              startet es leer (run → Store.reset). Der Stand des anderen Kontos liegt
  //                              auf dem Server (Abmelden gleicht vorher ab).
  function signedIn(name) {
    user = name;
    const s = load(KEY_SERVER);
    const same = s && s.owner && s.owner.toLowerCase() === name.toLowerCase();   // Namen ohne Gross/klein
    if (same && s.rev != null) cfg = { ...s, owner: name };
    else if (s && s.owner && !same && hasLocal()) cfg = { owner: name, sha: null, rev: 0, syncedRev: 0, lastSync: 0, foreign: true };
    else cfg = { owner: name, sha: null, rev: hasLocal() ? 1 : 0, syncedRev: 0, lastSync: 0 };
    state.conflict = null;
    save();
  }
  async function account(path, body) {
    await ready;
    const res = await srv("POST", path, body);
    signedIn(res.username);
    set("idle");
    return now();
  }
  // Vor dem Anmelden eines anderen Kontos: Name des bisherigen Kontos, falls in diesem Browser noch
  // Ungesichertes von ihm liegt (Änderungen seit dem letzten Abgleich, z. B. weil die Sitzung ablief,
  // oder ein Lernstand nach dem Abmelden). Die App bietet dann eine Sicherung an, bevor signedIn()
  // den Stand durch den des neuen Kontos ersetzt.
  function unsavedOwner(name) {
    const s = load(KEY_SERVER);
    if (!s || !s.owner || s.owner.toLowerCase() === name.trim().toLowerCase()) return null;
    return (s.rev != null ? s.rev > s.syncedRev : hasLocal()) ? s.owner : null;
  }
  const login = (username, password) => account("login", { username: username.trim(), password });
  const register = (username, password) => account("register", { username: username.trim(), password });
  const changePassword = (old, neu) => srv("POST", "password", { old, new: neu });
  // Abmelden: vorher noch abgleichen; der Lernstand bleibt im Browser (ausser die App löscht ihn danach)
  async function logout() {
    if (active()) { await now(); if (state.status !== "ok") throw new Error(`Abgleich vor dem Abmelden fehlgeschlagen: ${state.message || state.status}`); }
    await srv("POST", "logout");
    clearTimeout(timer);
    cfg = cfg && { owner: cfg.owner };
    user = null; state.conflict = null;
    save();
    set("off");
  }

  // ---------- Alte Daten aus GitHub übernehmen (Server-Modus) ----------
  // Liest lernstand.json, geschichten/*.json und kanji-vorschlaege.json aus dem Repo und schreibt sie
  // auf den Server (vorhandene werden ersetzt). Das Token wird nur für diesen Vorgang gebraucht und
  // nirgends gespeichert. ask(): Rückfrage, bevor ein vorhandener Stand überschrieben wird; false bricht ab.
  async function importFromGitHub(repo, token, ask) {
    await ready;
    if (!(mode === "server" && active())) throw new Error("Bitte zuerst anmelden");
    const gh = gitHub(await checkRepo(repo, token));
    const lern = await gh.get(FILE);
    const stories = [];
    for (const f of await gh.list("geschichten")) {
      if (f.type !== "file" || !/^[a-z0-9-]+\.json$/.test(f.name)) continue;   // nur IDs, die der Server annimmt
      const file = await gh.get(`geschichten/${f.name}`);
      if (file) stories.push({ path: `geschichten/${f.name}`, text: file.text });
    }
    const kanji = await gh.get(KANJI);
    if (!lern && !stories.length && !kanji) throw new Error("Im Repo liegen keine Binjeru-Daten");

    const cur = await server.get(FILE);
    const used = (cur && !isEmpty(JSON.parse(cur.text))) || (await server.list("")).some(f => f.name !== FILE);
    if (used && !(await ask())) return null;

    return exclusive(async () => {
      set("busy");
      try {
        const put = async (path, text, msg) => server.put(path, text, msg, (await server.get(path))?.sha ?? null);
        for (const s of stories) await put(s.path, s.text, "Aus GitHub übernommen");
        if (kanji) await put(KANJI, kanji.text, "Aus GitHub übernommen");
        if (lern) {
          const sha = await put(FILE, lern.text, "Aus GitHub übernommen");
          state.conflict = null;
          await adopt({ text: lern.text, sha });
        }
        set("ok");
        return { lernstand: !!lern, stories: stories.length, kanji: !!kanji };
      } catch (err) { set("error", err.message); throw err; }
    });
  }

  // ---------- Start ----------
  // Läuft sofort beim Laden (auch in der Werkstatt, die start() nie aufruft)
  async function detect() {
    let res = null, data = null;
    try {
      res = await fetch("api/me", { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(5000) });
      data = await res.json();
    } catch { /* offline, zu langsam, kein Server (404-Seite) */ }
    const stored = load(KEY_SERVER);
    if (res && res.ok && data && data.username) { mode = "server"; signedIn(data.username); }
    else if (res && res.status === 401 && data) { mode = "server"; cfg = stored; }
    // Offline auf dem Server-Origin: mit dem gemerkten Konto weiterzählen, abgeglichen wird später
    else if ((!data || res.status >= 500) && stored && stored.rev != null) { mode = "server"; cfg = stored; user = stored.owner; }
    else { mode = "github"; cfg = load(KEY); }
    if (pending) { pending = false; changed(); }
    set(active() ? "idle" : "off");
  }

  function start() {
    Store.onChange(changed);
    ready.then(() => now());
    document.addEventListener("visibilitychange", () => {
      // Beim Verlassen ausstehende Änderungen sofort hochladen, beim Zurückkommen nachsehen
      if (document.hidden) { if (timer) now(); }
      else now();
    });
    window.addEventListener("online", () => now());
  }

  const ready = detect();

  return {
    start, now, schedule, connect, disconnect, resolve, replaceRemote, importFromGitHub,
    login, register, logout, changePassword, unsavedOwner, ready,
    onUpdate: fn => listeners.push(fn),
    beforeAdopt: fn => beforeAdopt.push(fn),
    files: fileApi,
    get state() { return state; },
    get mode() { return mode; },
    // Änderungen in diesem Browser, die noch nicht abgeglichen sind
    get unsaved() { return cfg && cfg.rev != null ? Math.max(0, cfg.rev - cfg.syncedRev) : 0; },
    get config() {
      if (!active()) return null;
      return mode === "server"
        ? { repo: "Binjeru-Server", lastSync: cfg.lastSync, server: true, username: user }
        : { repo: cfg.repo, lastSync: cfg.lastSync };
    },
  };
})();
