// Binjeru-Server: liefert die App aus und speichert den Lernstand pro Konto in SQLite.
// Anmeldung mit Benutzername + Passwort, Sitzung im HttpOnly-Cookie.
import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const APP_DIR = join(import.meta.dir, "..");
const MAX_BODY = 25 * 1024 * 1024;
const SEGMENT = /^[A-Za-z0-9._-]+$/;
// Nur die Dateien, die die App schreibt (öffentlicher Server: kein beliebiger Speicher)
const ALLOWED = /^(lernstand\.json|kanji-vorschlaege\.json|(geschichten|fundstuecke)\/[a-z0-9-]+\.json)$/;
const QUOTA = 50 * 1024 * 1024;   // Bytes pro Konto
const USERNAME = /^[a-zA-Z0-9_.-]{3,32}$/;
const DAY = 86400_000;
const SESSION_DAYS = 180, RENEW_BELOW_DAYS = 90;
const COOKIE = "binjeru_session";
const BAD_LOGIN = "Benutzername oder Passwort falsch";

const json = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (status, error) => json({ error }, status);
const noContent = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
const sha256 = (text) => new Bun.CryptoHasher("sha256").update(text).digest("hex");
const validPassword = (p) => typeof p === "string" && p.length >= 8 && p.length <= 200;

// Pfad wie "geschichten/x.json" prüfen; null, wenn ungültig
function cleanPath(raw) {
  let p;
  try { p = decodeURIComponent(raw); } catch { return null; }
  if (!p || p.length > 200) return null;
  const ok = p.split("/").every((s) => SEGMENT.test(s) && s !== "." && s !== "..");
  return ok ? p : null;
}

// ponytail: in-memory limiter, resets on restart, single instance only; move to a DB table if we ever run several
const hits = new Map();
const limited = (key, max) => { const h = hits.get(key); return !!h && h.until > Date.now() && h.n >= max; };
function hit(key, windowMs) {
  const now = Date.now();
  let h = hits.get(key);
  if (!h || h.until <= now) hits.set(key, (h = { n: 0, until: now + windowMs }));
  h.n++;
  if (hits.size > 10000) for (const [k, v] of hits) if (v.until <= now) hits.delete(k);
}

export function startServer({ port = 8080, dbPath = "/data/binjeru.sqlite", insecureCookies = process.env.INSECURE_COOKIES === "1" } = {}) {
  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new Database(dbPath, { create: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  db.exec(readFileSync(join(import.meta.dir, "schema.sql"), "utf8"));
  const dummyHash = Bun.password.hashSync("binjeru-dummy-passwort"); // für gleich lange Antworten bei unbekannten Namen

  const q = {
    userByName: db.prepare("SELECT id, username, password_hash FROM users WHERE username = ?"),
    userById: db.prepare("SELECT id, username, password_hash FROM users WHERE id = ?"),
    addUser: db.prepare("INSERT INTO users (username, password_hash, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)"),
    setPassword: db.prepare("UPDATE users SET password_hash = ? WHERE id = ?"),
    seen: db.prepare("UPDATE users SET last_seen_at = ? WHERE id = ?"),
    session: db.prepare("SELECT s.user_id, s.expires_at, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"),
    addSession: db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)"),
    renew: db.prepare("UPDATE sessions SET expires_at = ? WHERE token_hash = ?"),
    endSession: db.prepare("DELETE FROM sessions WHERE token_hash = ?"),
    endOthers: db.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?"),
    purge: db.prepare("DELETE FROM sessions WHERE expires_at <= ?"),
    used: db.prepare("SELECT COALESCE(SUM(length(CAST(content AS BLOB))), 0) AS n FROM files WHERE user_id = ? AND path != ?"),
    getFile: db.prepare("SELECT content, sha FROM files WHERE user_id = ? AND path = ?"),
    listFiles: db.prepare("SELECT path, sha FROM files WHERE user_id = ? AND substr(path, 1, ?) = ? ORDER BY path"),
    upsert: db.prepare(
      "INSERT INTO files (user_id, path, content, sha, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
      "ON CONFLICT(user_id, path) DO UPDATE SET content = ?3, sha = ?4, updated_at = ?5"),
    remove: db.prepare("DELETE FROM files WHERE user_id = ? AND path = ?"),
  };

  // Prüfen und Schreiben in einer Transaktion, damit nicht zwei PUTs mit demselben sha gewinnen
  const put = db.transaction((uid, path, text, sha) => {
    if ((q.getFile.get(uid, path)?.sha ?? null) !== sha) return 409;
    if (q.used.get(uid, path).n + Buffer.byteLength(text) > QUOTA) return 413;
    const next = sha256(text);
    q.upsert.run(uid, path, text, next, Date.now());
    return next;
  });
  const del = db.transaction((uid, path, sha) => {
    const cur = q.getFile.get(uid, path);
    if (!cur) return 404;
    if (cur.sha !== sha) return 409;
    q.remove.run(uid, path);
    return 204;
  });

  const cookie = (value, maxAge) =>
    `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${insecureCookies ? "" : "; Secure"}`;
  const withCookie = (res, value, maxAge) => (res.headers.append("Set-Cookie", cookie(value, maxAge)), res);
  const tokenOf = (req) => req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];

  function startSession(res, userId) {
    const now = Date.now();
    q.purge.run(now);
    const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
    q.addSession.run(sha256(token), userId, now, now + SESSION_DAYS * DAY);
    return withCookie(res, token, SESSION_DAYS * 86400);
  }

  function list(uid, dir) {
    const prefix = dir ? dir + "/" : "";
    const out = [], dirs = new Set();
    for (const { path, sha } of q.listFiles.all(uid, prefix.length, prefix)) {
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf("/");
      if (slash < 0) out.push({ name: rest, path, type: "file", sha });
      else dirs.add(rest.slice(0, slash));
    }
    for (const name of dirs) out.push({ name, path: prefix + name, type: "dir" });
    return out;
  }

  // Herkunft der Seite, wie der Browser sie sieht (hinter Caddy aus X-Forwarded-*)
  function ownOrigin(req, url) {
    const first = (h) => req.headers.get(h)?.split(",")[0].trim();
    return `${first("x-forwarded-proto") || url.protocol.slice(0, -1)}://${first("x-forwarded-host") || req.headers.get("host")}`;
  }

  async function api(req, url, ip) {
    const route = url.pathname, method = req.method;
    if (method !== "GET" && method !== "HEAD") {
      if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) return fail(403, "Content-Type application/json nötig");
      const origin = req.headers.get("origin");
      if (origin && origin !== ownOrigin(req, url)) return fail(403, "Fremde Herkunft");
      if (Number(req.headers.get("content-length")) > MAX_BODY) return fail(413, "Zu gross");
    }
    const body = async () => { try { return (await req.json()) ?? {}; } catch { return {}; } };

    if (route === "/api/register" && method === "POST") {
      if (limited(`reg:${ip}`, 5)) return fail(429, "Zu viele Registrierungen, bitte später nochmals versuchen");
      hit(`reg:${ip}`, 60 * 60_000);
      const { username, password } = await body();
      if (typeof username !== "string" || !USERNAME.test(username)) return fail(400, "Benutzername: 3–32 Zeichen, nur Buchstaben, Ziffern, _ . -");
      if (!validPassword(password)) return fail(400, "Passwort: 8–200 Zeichen");
      const hash = await Bun.password.hash(password);
      try { q.addUser.run(username, hash, Date.now()); }
      catch (e) { if (String(e).includes("UNIQUE")) return fail(409, "Benutzername vergeben"); throw e; }
      return startSession(json({ username }), q.userByName.get(username).id);
    }
    if (route === "/api/login" && method === "POST") {
      const { username, password } = await body();
      const name = typeof username === "string" ? username.toLowerCase() : "";
      const kUser = `login:${ip}:${name}`, kIp = `login:${ip}`;
      if (limited(kUser, 10) || limited(kIp, 30)) return fail(429, "Zu viele Versuche, bitte später nochmals versuchen");
      // Vor dem (langsamen) Prüfen zählen, sonst rutschen parallele Versuche am Limit vorbei
      hit(kUser, 15 * 60_000); hit(kIp, 15 * 60_000);
      const user = name ? q.userByName.get(name) : null;
      const ok = await Bun.password.verify(typeof password === "string" ? password : "", user?.password_hash ?? dummyHash);
      if (!user || !ok) return fail(401, BAD_LOGIN);
      hits.delete(kUser);
      return startSession(json({ username: user.username }), user.id);
    }
    if (route === "/api/logout" && method === "POST") {
      const token = tokenOf(req);
      if (token) q.endSession.run(sha256(token));
      return withCookie(noContent(), "", 0);
    }

    // Ab hier nur mit gültiger Sitzung
    const token = tokenOf(req);
    const now = Date.now();
    const s = token && q.session.get(sha256(token), now);
    if (!s) return fail(401, "Nicht angemeldet");
    q.seen.run(now, s.user_id);
    const res = await authed(req, url, s, token, body);
    // Gleitender Ablauf: bei weniger als 90 Tagen Rest wieder auf 180 Tage verlängern
    if (s.expires_at - now < RENEW_BELOW_DAYS * DAY) {
      q.renew.run(now + SESSION_DAYS * DAY, sha256(token));
      withCookie(res, token, SESSION_DAYS * 86400);
    }
    return res;
  }

  async function authed(req, url, s, token, body) {
    const route = url.pathname, method = req.method, uid = s.user_id;
    if (route === "/api/me" && method === "GET") return json({ username: s.username });
    if (route === "/api/password" && method === "POST") {
      const { old, new: next } = await body();
      if (!validPassword(next)) return fail(400, "Passwort: 8–200 Zeichen");
      const user = q.userById.get(uid);
      if (typeof old !== "string" || !(await Bun.password.verify(old, user.password_hash))) return fail(403, "Altes Passwort falsch");
      q.setPassword.run(await Bun.password.hash(next), uid);
      q.endOthers.run(uid, sha256(token));
      return noContent();
    }
    if (route === "/api/files" && method === "GET") {
      const dir = (url.searchParams.get("dir") || "").replace(/^\/+|\/+$/g, "");
      if (dir && !cleanPath(dir)) return fail(400, "Ungültiger Ordner");
      return json(list(uid, dir));
    }
    if (!route.startsWith("/api/files/")) return fail(404, "Unbekannte Route");

    const path = cleanPath(route.slice("/api/files/".length));
    if (!path || !ALLOWED.test(path)) return fail(400, "Ungültiger Pfad");
    if (method === "GET") {
      const f = q.getFile.get(uid, path);
      return f ? json({ text: f.content, sha: f.sha }) : fail(404, "Datei nicht gefunden");
    }
    if (method === "PUT") {
      const b = await body();
      if (typeof b.text !== "string" || !(b.sha == null || typeof b.sha === "string")) return fail(400, "Erwartet {text, sha}");
      const r = put(uid, path, b.text, b.sha ?? null);
      if (r === 409) return fail(409, "Konflikt: Datei wurde inzwischen geändert");
      if (r === 413) return fail(413, "Speicherplatz des Kontos voll (50 MB)");
      return json({ sha: r });
    }
    if (method === "DELETE") {
      const status = del(uid, path, (await body()).sha);
      if (status === 204) return noContent();
      return fail(status, status === 404 ? "Datei nicht gefunden" : "Konflikt: Datei wurde inzwischen geändert");
    }
    return fail(405, "Methode nicht erlaubt");
  }

  // Statische Dateien der App; server/, Punktdateien und Ausbrüche aus dem App-Ordner sind tabu
  async function serveStatic(req, url) {
    let p;
    try { p = decodeURIComponent(url.pathname); } catch { return new Response("Not found", { status: 404 }); }
    if (p.endsWith("/")) p += "index.html";
    const segs = p.split("/").filter(Boolean);
    if (!segs.length || segs[0] === "server" || segs.some((s) => s.startsWith(".") || s.includes("\\")))
      return new Response("Not found", { status: 404 });
    const file = Bun.file(join(APP_DIR, ...segs));
    if (!(await file.exists())) return new Response("Not found", { status: 404 });

    const etag = `W/"${file.size.toString(36)}-${Math.floor(file.lastModified).toString(36)}"`;
    const headers = { "Cache-Control": "no-cache", ETag: etag, "Last-Modified": new Date(file.lastModified).toUTCString() };
    const ims = Date.parse(req.headers.get("if-modified-since") || "");
    const inm = req.headers.get("if-none-match");
    if (inm ? inm === etag : ims >= Math.floor(file.lastModified / 1000) * 1000)
      return new Response(null, { status: 304, headers });
    return new Response(file, { headers });
  }

  return Bun.serve({
    port,
    maxRequestBodySize: MAX_BODY + 1024,
    async fetch(req, server) {
      const url = new URL(req.url);
      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        // Caddy überschreibt X-Forwarded-For selbst; ohne Proxy zählt die Socket-Adresse
        const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || server.requestIP(req)?.address || "?";
        return api(req, url, ip);
      }
      if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
      return serveStatic(req, url);
    },
  });
}

if (import.meta.main) {
  const dbPath = process.env.DB_PATH || "/data/binjeru.sqlite";
  const server = startServer({ port: Number(process.env.PORT) || 8080, dbPath });
  console.log(`Binjeru läuft auf :${server.port} (DB ${dbPath}${process.env.INSECURE_COOKIES === "1" ? ", Cookies ohne Secure" : ""})`);
}
