/* Only cache the public UI and reader code. No journal, PDF, auth, API, or
   arbitrary query-string response is written to Cache Storage. */
"use strict";
const CACHE = "flwr-shell-v3.3.0";
const BASE = new URL(self.registration.scope);
const SHELL = [
  "./", "manifest.webmanifest", "base.css", "fonts.css", "journal.css", "welcome.css",
  "stationery.js", "stationery.css", "studio.css", "studio.js", "bundles.js", "scenes.js", "meadow.js",
  "icons/initial.svg", "icons/flower.svg", "icons/monogram.svg", "icons/mushroom.svg",
  "fonts/gilda-display.woff2", "fonts/crimson-pro.woff2", "fonts/crimson-pro-italic.woff2",
  "fonts/dm-sans.woff2", "fonts/dm-mono.woff2"
].map(file => new URL(file, BASE).href);
const scenes = [
  "scenes/home-day.webp", "scenes/home-night.webp", "scenes/dock-day.webp", "scenes/dock-night.webp", "scenes/window-day.webp", "scenes/window-night.webp"
].map(file => new URL(file,BASE).href);
const optional = new URL("pdfjs-6.5.438/",BASE).href;
const historyPage = new URL("changelog", BASE).href;

self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // Pages redirects /index.html and /changelog.html to their clean URLs.
  await cache.addAll(SHELL.map(url => new Request(url,{cache:"reload"})));
  // A missing illustration must never prevent the writing shell from working offline.
  await Promise.allSettled(scenes.map(url => cache.add(new Request(url,{cache:"force-cache"}))));
  try {
    const response = await fetch(new URL("changelog.html",BASE), {cache:"reload"});
    if(response.ok) await cache.put(historyPage,response);
  } catch { /* Missing history must never block offline writing. */ }
})()));

self.addEventListener("activate", event => event.waitUntil((async () => {
  for(const key of await caches.keys()) {
    if(key.startsWith("flwr-shell-") && key!==CACHE) await caches.delete(key);
  }
  await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
  const req=event.request;
  if(req.method!=="GET" || req.headers.has("range") || req.headers.has("authorization")) return;
  const url = new URL(req.url);
  if(url.origin===BASE.origin && url.pathname.startsWith(BASE.pathname)){
    const path=url.pathname.slice(BASE.pathname.length);
    if(req.mode==="navigate" && ["","index.html","changelog","changelog.html"].includes(path)){
      const key=path.startsWith("changelog")?historyPage:BASE.href;
      event.respondWith((async()=>{
        const cache=await caches.open(CACHE);
        try {
          const response=await fetch(req);
          if(response.ok) {
            if(!url.search && !response.redirected) {
              try { await cache.put(key,response.clone()); } catch {}
            }
            return response;
          }
          return await cache.match(key) || response;
        } catch {
          return await cache.match(key) || new Response("Reconnect to open this page.",{status:503});
        }
      })());
      return;
    }
    if(url.search || !(SHELL.includes(url.href) || scenes.includes(url.href) || url.href.startsWith(optional)))return;
  } else if(url.search || !url.href.startsWith("https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/"))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const hit=await cache.match(req);
    if(hit)return hit;
    const response=await fetch(req);
    if(response.ok && !response.redirected) {
      try { await cache.put(req,response.clone()); } catch {}
    }
    return response;
  })());
});
