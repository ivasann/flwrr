/* Only cache the public UI and reader code. No journal, PDF, auth, API, or
   arbitrary query-string response is written to Cache Storage. */
"use strict";
const CACHE = "flwr-shell-brand-v210";
const BASE = new URL(self.registration.scope);
const SHELL = [
  "./", "accounts.js", "fonts/PlayfairDisplay_400Regular.ttf", "icons/hatsu.svg", "icons/akari.svg", "icons/joya-tile.svg", "icons/flwr.svg", "icons/flower.svg", "icons/mushroom.svg", "icons/akari-tile.svg", "icons/monogram.svg", "icons/yuki-tile.svg", "icons/nanten.svg", "icons/joya.svg", "icons/kado.svg", "icons/hatsu-tile.svg", "icons/flwr-tab.svg", "icons/kado-tile.svg", "icons/yuki.svg", "icons/nanten-tile.svg", "scenes.js", "bundles.js", "stationery.js", "md.js", "folder.js", "studio.js", "YAML.js", "meadow.js", "vault.js", "local.js", "config.js", "PDFLib.js", "manifest.webmanifest", "base.css", "flwr-pricing-modal.css", "flwr-editions.css", "flwr-editions.js", "flwr-settings.css", "fonts.css", "journal.css", "welcome.css",
  "stationery.css", "studio.css", "scrapbook.css", "scrapbook-ui.js", "flwr-sketch.js", "demo-notes.json",
  "assets/keep-flwr-collage.png",

  "fonts/gilda-display.woff2", "fonts/crimson-pro.woff2", "fonts/crimson-pro-italic.woff2",
  "fonts/dm-sans.woff2", "fonts/dm-mono.woff2", "brand/wordmark.svg", "brand/favicon.svg", "brand/icon-squircle.svg", "brand/icon-squircle-light.svg", "brand/brand-tokens.css", "brand/icon-192.png", "brand/wordmark-tagline/flwr-tagline-dark.svg", "brand/wordmark-tagline/flwr-tagline-light.svg"
].map(file => new URL(file, BASE).href);
const scenes = [
  "scenes/pricing.webp","scenes/desk.jpg","scenes/page.jpg","scenes/starry-night.jpg",
  "scenes/fuji-moon.jpg",
  "scenes/sakura-pond.jpg",
  "scenes/kyoto-lane.jpg",
  "scenes/coastal-train.jpg",
  "scenes/misty-amber.jpg",
  "scenes/home-day.webp", "scenes/home-night.webp", "scenes/dock-day.webp", "scenes/dock-night.webp", "scenes/window-day.webp", "scenes/window-night.webp"
].map(file => new URL(file,BASE).href);
const optional = new URL("pdfjs-6.5.438/",BASE).href;
const historyPage = new URL("changelog", BASE).href;

self.addEventListener("install", event => event.waitUntil((async () => {
  self.skipWaiting();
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
  if(/^\/(auth|api|health)(\/|$)/.test(url.pathname)||["auth","code","state","error","billing","checkout_id"].some(k=>url.searchParams.has(k)))return;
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
    if((path==="studio.css" || path==="icons/flwr-tab.svg") && url.search==="?v=cloud34")url.search="";
    if(path==="brand/favicon.svg" && url.search==="?v=brand1")url.search="";
    if((url.search==='?v=cloud22'||/^\?v=sb\d+$/.test(url.search))&&/\.(js|css)$/.test(path))url.search='';
    if(url.search || !(SHELL.includes(url.href) || scenes.includes(url.href) || url.href.startsWith(optional)))return;
  } else return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const hit=await cache.match(url.href);
    if(hit)return hit;
    const response=await fetch(req);
    if(response.ok && !response.redirected) {
      try { await cache.put(url.href,response.clone()); } catch {}
    }
    return response;
  })());
});
