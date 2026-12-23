/* The service worker's navigation branch, driven against stub caches and fetch.
   No framework: node test/sw.test.mjs  (or: npm test)

   Worth a suite of its own because it is the only code between the app icon and
   first paint, and its failure mode is invisible on a desk: every path here is
   fast on localhost, and the one that used to hang for tens of seconds — a network
   that neither answers nor refuses — is the one a phone meets most.

   Timers are scaled 100x so the 1500ms wait costs 15ms here. The race is real,
   only the clock is short. */
import { readFileSync } from "node:fs";

let pass = 0, fail = 0;
const eq = (got, want, label) => {
  if (got === want) { pass++; return; }
  fail++;
  console.log(`  FAIL ${label}\n       got  ${got}\n       want ${want}`);
};

const src = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");

const ORIGIN = "https://example.test/";
const address = (r) => new URL(typeof r === "string" ? r : r.url, ORIGIN).href;

/* The worker with the network and the cache both supplied by the caller. `net`
   is swappable, so one worker can be installed online and then opened offline. */
function boot({ network, cached }) {
  const handlers = {};
  const put = [];
  const store = new Map(Object.entries(cached || {}).map(([k, v]) => [address(k), v]));
  const asked = new Map();
  const world = { net: network };

  /* Every response here says Vary: Origin, as Vite's own server does, and a real
     cache then only answers a request sent with the same Origin header. The browser
     sends one for the app's script and the worker's own downloads carry none, so a
     file saved at install is not found by the page that needs it. */
  const origin = (req) => (typeof req === "string" ? "" : req.origin || "");
  const match = (req, { ignoreVary = false } = {}) => {
    const url = address(req);
    return Promise.resolve(ignoreVary || origin(req) === (asked.get(url) ?? "") ? store.get(url) : undefined);
  };
  const caches = {
    match,
    open: () => Promise.resolve({
      match,
      put: (req, res) => { put.push([address(req), res]); store.set(address(req), res); asked.set(address(req), origin(req)); return Promise.resolve(); },
    }),
    keys: () => Promise.resolve([]),
  };

  const self = {
    addEventListener: (type, fn) => (handlers[type] = fn),
    location: { origin: new URL(ORIGIN).origin, href: ORIGIN + "sw.js" },
    skipWaiting: () => {},
    clients: { claim: () => {} },
  };

  new Function("self", "caches", "fetch", "setTimeout", "URL", src)(
    self,
    caches,
    (req) => world.net(address(req)),
    (fn, ms) => globalThis.setTimeout(fn, ms / 100),
    URL
  );

  const install = async () => {
    let waited;
    handlers.install({ waitUntil: (p) => (waited = p) });
    await waited;
  };
  /* What the browser would have been handed for this request. */
  const open = (url = ORIGIN, mode = "navigate") => {
    let painted, waited;
    handlers.fetch({
      request: { method: "GET", url: address(url), mode, origin: mode === "cors" ? self.location.origin : "" },
      respondWith: (p) => (painted = p),
      waitUntil: (p) => (waited = p),
    });
    return { painted, waited };
  };
  return { install, open, put, store, world };
}

function launch({ network, cached, url }) {
  const w = boot({ network, cached });
  return { ...w.open(url), put: w.put };
}

const res = (tag, ok = true, html = "") =>
  ({ ok, tag, text: () => Promise.resolve(html), clone: () => res(tag + ":copy", ok, html) });
const after = (ms, v) => new Promise((r) => globalThis.setTimeout(() => r(v), ms));

const shell = { [ORIGIN]: res("cached-shell") };

/* What `vite build` writes: the page names its own bundle, manifest and icons. */
const pageFor = (build) => `<link rel="manifest" href="./manifest.webmanifest" />
  <link rel="icon" href="./icon-192.png" />
  <a href="https://elsewhere.test/page">out</a>
  <script type="module" crossorigin src="./assets/index-${build}.js"></script>`;
const site = (build) => (url) =>
  Promise.resolve(url === ORIGIN ? res("page-" + build, true, pageFor(build)) : res(url.slice(ORIGIN.length)));
const offline = () => Promise.reject(new Error("offline"));
const tagOf = (r) => (r ? r.tag.replace(/(:copy)+$/, "") : undefined);

const run = async () => {
  /* A network that answers promptly still wins: a fresh build is never hidden
     behind the cache when there is a working connection. */
  {
    const { painted, put } = launch({ network: () => Promise.resolve(res("network")), cached: shell });
    eq((await painted).tag, "network", "fast network wins the race");
    await after(5);
    eq(put.length, 1, "the network response is cached for the next launch");
    eq(put[0][1].tag, "network:copy", "the cached copy is the clone, not the consumed body");
  }

  /* The regression this file exists for. A network that neither answers nor
     refuses used to block first paint until TCP gave up. */
  {
    const t0 = Date.now();
    const { painted, put } = launch({ network: () => after(60, res("network")), cached: shell });
    eq((await painted).tag, "cached-shell", "a stalled network falls back to the cached shell");
    eq(Date.now() - t0 < 40, true, "the fallback does not wait for the network");
    await after(60);
    eq(put.length, 1, "the slow response still reaches the cache once it lands");
  }

  /* Offline, refused, DNS failure — the old fast-failing path, still covered. */
  {
    const { painted } = launch({ network: () => Promise.reject(new Error("offline")), cached: shell });
    eq((await painted).tag, "cached-shell", "a rejected fetch falls back to the cached shell");
  }

  /* A deep link the cache has never seen falls back to the app root, which is the
     only entry the SPA has. */
  {
    const { painted } = launch({
      network: offline,
      cached: { "./": res("root-shell") },
      url: "https://example.test/?from=share",
    });
    eq((await painted).tag, "root-shell", "an uncached navigation falls back to the app root");
  }

  /* A 404 or 500 must not evict the good shell. */
  {
    const { painted, put } = launch({ network: () => Promise.resolve(res("error-page", false)), cached: shell });
    eq((await painted).tag, "error-page", "an error response is still what the network said");
    await after(5);
    eq(put.length, 0, "a failed response is never cached over the working shell");
  }

  /* One visit is all it takes. The page and its bundle load before this worker
     exists, so nothing it sees go past can be what it saves: it has to fetch them
     itself while installing. */
  {
    const w = boot({ network: site("A") });
    await w.install();
    w.world.net = offline;
    eq(tagOf(await w.open().painted), "page-A", "after one visit the page opens with the network gone");
    eq(tagOf(await w.open("./assets/index-A.js", "cors").painted.catch(() => null)), "assets/index-A.js",
      "after one visit the app's code is there too");
    eq(tagOf(w.store.get(ORIGIN + "manifest.webmanifest")), "manifest.webmanifest", "the manifest is saved at install");
    eq(tagOf(w.store.get(ORIGIN + "icon-192.png")), "icon-192.png", "the icon is saved at install");
    eq([...w.store.keys()].every((k) => k.startsWith(ORIGIN)), true, "a link to another site is not downloaded");
  }

  /* Saving is best effort: the connection dropping mid-install must not leave the
     device with no worker at all. */
  {
    const w = boot({ network: offline });
    eq(await w.install().then(() => "installed", () => "failed"), "installed", "install survives a dead network");
    eq(w.store.size, 0, "and saves nothing it could not fetch");
  }

  /* A page whose bundle is missing is a blank screen, which is worse than the
     browser's own offline page. The page goes in last, or not at all. */
  {
    const w = boot({ network: (url) => (url.endsWith(".js") ? Promise.resolve(res("gone", false)) : site("A")(url)) });
    await w.install();
    eq(w.store.has(ORIGIN), false, "a page is not saved without its code");
  }

  /* A new build arriving after the cached shell has already painted: nothing on
     screen asks for the new bundle, so the page used to go in alone, and the next
     offline launch opened a page whose code had never been downloaded. */
  {
    const w = boot({ network: site("A") });
    await w.install();
    w.world.net = (url) => (url === ORIGIN ? after(40).then(() => site("B")(url)) : site("B")(url));
    const slow = w.open();
    eq(tagOf(await slow.painted), "page-A", "a slow launch opens the build it has");
    await slow.waited;
    w.world.net = offline;
    eq(tagOf(await w.open().painted), "page-B", "the next launch opens the new build");
    eq(tagOf(await w.open("./assets/index-B.js", "cors").painted.catch(() => null)), "assets/index-B.js",
      "with the new build's code beside it");
  }

  /* The same drop part-way through an update keeps the build that works. */
  {
    const w = boot({ network: site("A") });
    await w.install();
    w.world.net = (url) => (url === ORIGIN ? site("B")(url) : offline());
    const cut = w.open();
    eq(tagOf(await cut.painted), "page-B", "the network's page is still what paints");
    await cut.waited;
    w.world.net = offline;
    eq(tagOf(await w.open().painted), "page-A", "a half-downloaded build never replaces the whole one");
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
};

console.log("service worker navigation");
run();
