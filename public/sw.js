/* Offline cache. Vite fingerprints the assets, so they are immutable and cached
   forever; index.html is not, so it goes network-first — otherwise a new build
   ships and the phone keeps booting the old one off the cache. */
// ponytail: superseded bundles stay cached until CACHE is bumped, which drops the
// whole cache on activate. Fine at a few hundred KB a build; if it ever matters,
// prune entries not in the current index.html instead.
const CACHE = "kotoba-v1";

/* One file per address, whatever headers asked for it. A server that sends
   Vary: Origin otherwise hides the saved bundle from the page: the browser's script
   request has an Origin header and the download in keep() below has none. */
const saved = (req) => caches.match(req, { ignoreVary: true });

/* Save a page together with everything it names — its bundle, the manifest, the
   icons. The page goes in last: one saved without its bundle is a blank screen
   offline, so a download that breaks off part-way leaves the cache as it was. */
async function keep(req, page) {
  if (!page.ok) return;
  const html = await page.clone().text();
  const cache = await caches.open(CACHE);
  const parts = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => new URL(m[1], self.location.href))
    .filter((u) => u.origin === self.location.origin);
  await Promise.all(parts.map(async ({ href }) => {
    if (await saved(href)) return;
    const res = await fetch(href);
    if (!res.ok) throw new Error(href + " answered " + res.status);
    await cache.put(href, res);
  }));
  await cache.put(req, page);
}

/* A first visit loads the page before this worker exists, so none of it passes
   through the fetch handler below. Fetching it here is what lets one visit be
   enough. Best effort: with the connection gone the worker still installs, and
   the next visit saves the page instead. The dictionaries are left out on purpose
   — see warmDict in src/api.js. */
self.addEventListener("install", (e) =>
  e.waitUntil(fetch("./").then((page) => keep("./", page)).catch(() => {}).then(() => self.skipWaiting()))
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    /* Still network first, so a new build is never hidden behind the cache — but only
       for a moment. A bare fetch fails fast on a refused connection and not at all on
       a dead one: an installed app launched against a stopped dev server or a wifi
       with no route out blocked first paint until TCP gave up, tens of seconds of
       staring at the splash. The cached shell now takes over after a second and a
       half, and the network copy still lands in the cache for the next launch. */
    const shell = () => saved(req).then((hit) => hit || saved("./"));
    const net = fetch(req);
    e.waitUntil(net.then((page) => keep(req, page.clone())).catch(() => {}));
    e.respondWith(
      Promise.race([net, new Promise((r) => setTimeout(r, 1500))]).then((res) => res || shell(), shell)
    );
    return;
  }
  const store = (res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  };
  e.respondWith(saved(req).then((hit) => hit || fetch(req).then(store)));
});
