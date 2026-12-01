"use strict";
// Service Worker: holt jede Datei der App zuerst frisch vom Server (der Browser-Zwischenspeicher wird
// umgangen, unveränderte Dateien kosten nur eine kurze Rückfrage). Damit genügt nach einem Update
// einfaches Neuladen. Die zuletzt geladenen Dateien bleiben als Reserve: ohne Netz, bei einem
// Serverfehler (5xx, z. B. Proxy läuft, App dahinter nicht) und wenn der Server zu lange braucht.
// Fremde Adressen (GitHub-API, CDN) werden nicht angefasst.

const CACHE = "binjeru";
const WAIT = 4000;      // so lange (ms) auf den Server warten, wenn eine Reserve da ist
const PAUSE = 30000;    // nach einer Zeitüberschreitung so lange nicht mehr warten
let slowUntil = 0;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const req = e.request;
  const url = new URL(req.url);
  // Konto- und Lernstand-API des Binjeru-Servers nie zwischenspeichern (private Daten, immer aktuell)
  if (req.method !== "GET" || url.origin !== self.location.origin || /\/api(\/|$)/.test(url.pathname)) return;
  const net = fetch(req.url, { cache: "no-cache", credentials: "same-origin" });
  // Auch eine späte Antwort aktualisiert noch die Reserve
  e.waitUntil(net.then(res => {
    if (!res.ok) return;
    const copy = res.clone();
    return caches.open(CACHE).then(c => c.put(req.url, copy));
  }).catch(() => { /* kein Netz oder kein Platz */ }));
  e.respondWith(answer(req.url, net));
});

async function answer(url, net) {
  const usable = net.then(res => (res.status >= 500 ? null : res), () => null);
  const hit = await caches.match(url);
  if (!hit) return net.catch(() => Response.error());
  if (Date.now() < slowUntil) return hit;
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(resolve, WAIT, "late"); });
  const res = await Promise.race([usable, late]);
  clearTimeout(timer);
  if (res === "late") { slowUntil = Date.now() + PAUSE; return hit; }
  return res || hit;
}
