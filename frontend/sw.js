/* flwr offline shell. Only public static resources are cached. */
"use strict";
const CACHE="flwr-shell-v4";
const BASE=new URL(self.registration.scope);
const LOCAL=["index.html","pricing.html","manifest.webmanifest","icons/initial.svg"].map(path=>new URL(path,BASE).href);
const TAILWIND="https://cdn.tailwindcss.com/";
const FONTS="https://fonts.googleapis.com/css2?family=Gilda+Display&family=Crimson+Pro:wght@400;500;600&family=DM+Mono:wght@400;500&display=swap";
const externalAllowed=url=>url.origin==="https://cdn.tailwindcss.com"&&url.pathname==="/" ||
  url.origin==="https://fonts.googleapis.com"&&url.pathname==="/css2" ||
  url.origin==="https://fonts.gstatic.com"&&url.pathname.startsWith("/s/") ||
  url.origin==="https://cdn.jsdelivr.net"&&url.pathname.startsWith("/npm/pdfjs-dist@6.5.438/");
function cacheable(response){return !response.redirected &&
  !/private|no-store/i.test(response.headers.get("cache-control")||"") &&
  (response.ok||response.type==="opaque")}
self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(LOCAL.map(async url=>{
      // Workers redirects explicit .html URLs. Request known public routes directly.
      const options={cache:"reload",credentials:"omit",redirect:"error"};
      const canonical=url===LOCAL[0]?BASE.href:url===LOCAL[1]?new URL("pricing",BASE).href:url;
      let response=await fetch(canonical,options);
      if(url===LOCAL[1]&&response.status===404)response=await fetch(url,options);
      if(!cacheable(response))throw Error("Unavailable public shell asset");
      await cache.put(url,response);
    }));
    try{const tw=await fetch(new Request(TAILWIND,{mode:"no-cors",cache:"reload"}));
    if(!cacheable(tw))throw Error("Could not cache layout");
    await cache.put(TAILWIND,tw)}catch{}
    await self.skipWaiting();
    try{const fonts=await fetch(new Request(FONTS,{mode:"no-cors",cache:"reload"}));if(cacheable(fonts))await cache.put(FONTS,fonts)}catch{}
  })());
});
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith("flwr-shell-")&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  // Never intercept private endpoints, including OAuth redirects back to /.
  if(url.origin===BASE.origin && (/^\/(auth|api|health)(\/|$)/.test(url.pathname) ||
      ['auth','code','state','error'].some(key=>url.searchParams.has(key))))return;
  if(req.method!=="GET"||req.headers.has("range")||req.headers.has("authorization"))return;
  if(url.origin===BASE.origin&&url.pathname.startsWith(BASE.pathname)){
    if(url.search)return;
    const relative=url.pathname.slice(BASE.pathname.length);
    const page=relative===""||relative==="index.html"?"index.html":relative==="pricing"||relative==="pricing.html"?"pricing.html":null;
    if(req.mode==="navigate"&&page){
      const key=new URL(page,BASE).href;
      event.respondWith((async()=>{
        const cache=await caches.open(CACHE);
        try{const response=await fetch(req);if(cacheable(response)&&/^text\/html\b/i.test(response.headers.get("content-type")||""))try{await cache.put(key,response.clone())}catch{}return response}
        catch{const cached=await cache.match(key);return cached||new Response("flwr is not cached yet. Reconnect and open it once.",{status:503,headers:{"Content-Type":"text/plain"}})}
      })());return;
    }
    if(!LOCAL.includes(url.href))return;
  }else if(!externalAllowed(url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(req);if(cached)return cached;
    const response=await fetch(req);
    if(cacheable(response))try{await cache.put(req,response.clone())}catch{}
    return response;
  })());
});
