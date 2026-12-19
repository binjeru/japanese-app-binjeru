// Ausführen mit: INSECURE_COOKIES=1 bun test server/
import { test, expect, beforeAll, afterAll } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "./server.js";

let server, base, dir, ipCounter = 0;
const JSON_H = { "Content-Type": "application/json" };

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "binjeru-"));
  server = startServer({ port: 0, dbPath: join(dir, "sub", "db.sqlite") });
  base = `http://localhost:${server.port}`;
});
afterAll(() => { server.stop(true); rmSync(dir, { recursive: true, force: true }); });

// Kleiner Client mit eigenem Cookie und eigener IP (damit sich die Limiter der Tests nicht stören)
function client(ip = `10.0.0.${++ipCounter}`) {
  let cookie = "";
  const call = async (path, { method = "GET", body, headers = {} } = {}) => {
    const res = await fetch(base + path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { ...(method !== "GET" ? JSON_H : {}), "X-Forwarded-For": ip, ...(cookie ? { Cookie: cookie } : {}), ...headers },
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0].endsWith("=") ? "" : set.split(";")[0];
    return res;
  };
  return {
    call,
    get cookie() { return cookie; },
    register: (username, password = "geheim123") => call("/api/register", { method: "POST", body: { username, password } }),
    login: (username, password) => call("/api/login", { method: "POST", body: { username, password } }),
    put: (path, text, sha) => call("/api/files/" + path, { method: "PUT", body: { text, sha } }),
  };
}

test("register → me → Dateien hin und zurück", async () => {
  const c = client();
  const reg = await c.register("Anna");
  expect(reg.status).toBe(200);
  expect(await reg.json()).toEqual({ username: "Anna" });
  expect(reg.headers.get("set-cookie")).toMatch(/^binjeru_session=[\w-]{43}; HttpOnly; SameSite=Lax; Path=\/; Max-Age=15552000$/);
  expect(await (await c.call("/api/me")).json()).toEqual({ username: "Anna" });

  const { sha } = await (await c.put("geschichten/a.json", "eins", null)).json();
  expect(sha).toBe(new Bun.CryptoHasher("sha256").update("eins").digest("hex"));
  expect((await c.put("geschichten/a.json", "doppelt", null)).status).toBe(409);
  expect((await c.put("kanji-vorschlaege.json", "x", "abc")).status).toBe(409);
  const sha2 = (await (await c.put("geschichten/a.json", "zwei", sha)).json()).sha;
  expect((await c.put("geschichten/a.json", "drei", sha)).status).toBe(409);

  const got = await c.call("/api/files/geschichten/a.json");
  expect(got.headers.get("cache-control")).toBe("no-store");
  expect(await got.json()).toEqual({ text: "zwei", sha: sha2 });

  await c.put("lernstand.json", "{}", null);
  expect(await (await c.call("/api/files?dir=geschichten")).json())
    .toEqual([{ name: "a.json", path: "geschichten/a.json", type: "file", sha: sha2 }]);
  expect((await (await c.call("/api/files")).json()).map((e) => e.path)).toEqual(["lernstand.json", "geschichten"]);
  // Bilder und Ton der Fundstücke liegen im eigenen Ordner
  expect((await c.put("fundstuecke/op-k1-panel-1.json", "{}", null)).status).toBe(200);

  const del = (sha) => c.call("/api/files/geschichten/a.json", { method: "DELETE", body: { sha } });
  expect((await del(sha)).status).toBe(409);
  expect((await del(sha2)).status).toBe(204);
  expect((await del(sha2)).status).toBe(404);
});

test("Benutzername vergeben (ohne Gross/Klein), ungültige Eingaben 400", async () => {
  const c = client();
  expect((await c.register("bertha")).status).toBe(200);
  const dup = await client().register("BERTHA");
  expect(dup.status).toBe(409);
  expect(await dup.json()).toEqual({ error: "Benutzername vergeben" });
  expect((await client().register("ab")).status).toBe(400);
  expect((await client().register("ok_name", "kurz")).status).toBe(400);
});

test("Login: falsches Passwort und unbekannter Name gleich 401, richtiges 200", async () => {
  await client().register("carla", "richtig123");
  const c = client();
  for (const [u, p] of [["carla", "falsch123"], ["niemand", "richtig123"]]) {
    const res = await c.login(u, p);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Benutzername oder Passwort falsch" });
  }
  const ok = await c.login("CARLA", "richtig123");
  expect(await ok.json()).toEqual({ username: "carla" });
  expect((await c.call("/api/me")).status).toBe(200);
});

test("Logout macht me 401", async () => {
  const c = client();
  await c.register("dora");
  const token = c.cookie;
  const out = await c.call("/api/logout", { method: "POST", body: {} });
  expect(out.status).toBe(204);
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await c.call("/api/me")).status).toBe(401);
  // auch das alte Token gilt nicht mehr
  expect((await fetch(base + "/api/me", { headers: { Cookie: token } })).status).toBe(401);
});

test("Dateien ohne Cookie 401, fremde Dateien unsichtbar", async () => {
  expect((await fetch(base + "/api/files")).status).toBe(401);
  expect((await fetch(base + "/api/files/lernstand.json", { method: "PUT", headers: JSON_H, body: '{"text":"x","sha":null}' })).status).toBe(401);
  const e = client(), f = client();
  await e.register("emil");
  await f.register("frida");
  await e.put("lernstand.json", "geheim", null);
  expect((await f.call("/api/files/lernstand.json")).status).toBe(404);
  expect(await (await f.call("/api/files")).json()).toEqual([]);
});

test("Passwort ändern beendet andere Sitzungen", async () => {
  const a = client(), b = client();
  await a.register("gina", "alt-passwort");
  await b.login("gina", "alt-passwort");
  expect((await a.call("/api/password", { method: "POST", body: { old: "falsch!!", new: "neu-passwort" } })).status).toBe(403);
  expect((await a.call("/api/password", { method: "POST", body: { old: "alt-passwort", new: "neu-passwort" } })).status).toBe(204);
  expect((await a.call("/api/me")).status).toBe(200);
  expect((await b.call("/api/me")).status).toBe(401);
  expect((await client().login("gina", "neu-passwort")).status).toBe(200);
});

test("Limiter: 429 nach zu vielen Registrierungen und Fehl-Logins", async () => {
  const r = client();
  for (let i = 0; i < 5; i++) expect((await r.register("x")).status).toBe(400);
  expect((await r.register("hanna")).status).toBe(429);

  const l = client();
  for (let i = 0; i < 10; i++) expect((await l.login("niemand", "falsch123")).status).toBe(401);
  expect((await l.login("niemand", "falsch123")).status).toBe(429);
  expect((await l.login("anderer", "falsch123")).status).toBe(401); // anderer Name, gleiche IP: noch unter 30
});

test("CSRF: fremde Herkunft und falscher Content-Type 403", async () => {
  const c = client();
  await c.register("ida");
  const evil = await c.call("/api/files/lernstand.json", { method: "PUT", body: { text: "x", sha: null }, headers: { Origin: "https://evil.example" } });
  expect(evil.status).toBe(403);
  const form = await c.call("/api/logout", { method: "POST", headers: { "Content-Type": "text/plain" } });
  expect(form.status).toBe(403);
  const same = await c.call("/api/files/lernstand.json", { method: "PUT", body: { text: "x", sha: null }, headers: { Origin: base } });
  expect(same.status).toBe(200);
  // hinter Caddy: Herkunft aus X-Forwarded-Host/-Proto
  const proxied = await c.call("/api/files/kanji-vorschlaege.json", { method: "PUT", body: { text: "y", sha: null },
    headers: { Origin: "https://binjeru.example", "X-Forwarded-Host": "binjeru.example", "X-Forwarded-Proto": "https" } });
  expect(proxied.status).toBe(200);
});

test("ungültige Pfade 400", async () => {
  const c = client();
  await c.register("jana");
  // ".."/"." im Klartext normalisiert schon der URL-Parser weg; kodiert muss der Server sie abweisen
  for (const p of ["..%2Fx.json", "a%2F..%2Fb.json", "a%2F.%2Fb.json", "a//b.json", "a%20b.json", "x".repeat(201), "beliebig.json", "geschichten/A.json"])
    expect((await c.call("/api/files/" + p)).status).toBe(400);
});

test("Speicher pro Konto begrenzt", async () => {
  const c = client();
  await c.register("kurt");
  const big = "x".repeat(26 * 1024 * 1024 - 100);
  expect((await c.put("geschichten/a.json", big.slice(0, 24 * 1024 * 1024), null)).status).toBe(200);
  expect((await c.put("geschichten/b.json", big.slice(0, 24 * 1024 * 1024), null)).status).toBe(200);
  expect((await c.put("geschichten/c.json", big.slice(0, 3 * 1024 * 1024), null)).status).toBe(413);
});

test("parallele Fehl-Logins bleiben am Limit", async () => {
  const p = client();
  const rs = await Promise.all(Array.from({ length: 40 }, () => p.login("parallel", "falsch123")));
  expect(rs.filter((r) => r.status === 401).length).toBeLessThanOrEqual(10);
});

test("statische Dateien und Sperren", async () => {
  const idx = await fetch(base + "/");
  expect(idx.status).toBe(200);
  expect(idx.headers.get("content-type")).toContain("text/html");
  expect((await fetch(base + "/", { headers: { "If-None-Match": idx.headers.get("etag") } })).status).toBe(304);
  for (const p of ["/server/server.js", "/server/schema.sql", "/.git/config", "/%2e%2e/etc/passwd", "/nix.html"])
    expect((await fetch(base + p)).status).toBe(404);
});

test("ohne INSECURE_COOKIES ist das Cookie Secure", async () => {
  const s = startServer({ port: 0, dbPath: join(dir, "secure.sqlite"), insecureCookies: false });
  const res = await fetch(`http://localhost:${s.port}/api/register`, { method: "POST", headers: JSON_H, body: '{"username":"kira","password":"geheim123"}' });
  expect(res.headers.get("set-cookie")).toEndWith("; Secure");
  s.stop(true);
});

test("gleitender Ablauf: kurz vor Ende wird verlängert und das Cookie neu gesetzt", async () => {
  const { Database } = await import("bun:sqlite");
  const c = client();
  await c.register("lena");
  expect((await c.call("/api/me")).headers.get("set-cookie")).toBeNull(); // frisch: nichts zu tun
  const raw = new Database(join(dir, "sub", "db.sqlite"));
  const hash = new Bun.CryptoHasher("sha256").update(c.cookie.split("=")[1]).digest("hex");
  raw.run("UPDATE sessions SET expires_at = ? WHERE token_hash = ?", [Date.now() + 10 * 86400_000, hash]);
  const res = await c.call("/api/me");
  expect(res.headers.get("set-cookie")).toContain("Max-Age=15552000");
  const { expires_at } = raw.query("SELECT expires_at FROM sessions WHERE token_hash = ?").get(hash);
  expect(expires_at).toBeGreaterThan(Date.now() + 170 * 86400_000);
  raw.close();
});
