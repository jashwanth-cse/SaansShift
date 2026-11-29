const CACHE_PREFIX = "saansshift-shell-";
const CACHE_NAME = `${CACHE_PREFIX}v2`;
const SHELL_DOCUMENTS = ["/", "/methodology"];
const STATIC_ASSETS = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

function extractNextAssetUrls(text) {
  const urls = new Set();
  for (const match of text.matchAll(/\/_next\/static\/[^"'\s<>)]+/g)) {
    urls.add(match[0]);
  }
  return urls;
}

async function cacheAssetWithCssDeps(cache, assetUrl, extraAssetQueue) {
  const response = await fetch(assetUrl, { cache: "no-cache" });
  if (!response.ok) return;
  await cache.put(assetUrl, response.clone());
  if (assetUrl.endsWith(".css")) {
    const css = await response.text();
    for (const nestedUrl of extractNextAssetUrls(css)) {
      extraAssetQueue.add(nestedUrl);
    }
  }
}

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const discoveredAssets = new Set(STATIC_ASSETS);

  for (const docUrl of SHELL_DOCUMENTS) {
    const response = await fetch(docUrl, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Failed to precache ${docUrl}: ${response.status}`);
    }
    await cache.put(docUrl, response.clone());
    const html = await response.text();
    for (const assetUrl of extractNextAssetUrls(html)) {
      discoveredAssets.add(assetUrl);
    }
  }

  const nestedCssAssets = new Set();
  await Promise.all(
    Array.from(discoveredAssets).map((url) => cacheAssetWithCssDeps(cache, url, nestedCssAssets)),
  );
  if (nestedCssAssets.size > 0) {
    await Promise.all(
      Array.from(nestedCssAssets).map((url) => cacheAssetWithCssDeps(cache, url, new Set())),
    );
  }
}

async function purgeObsoleteShellCaches() {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(purgeObsoleteShellCaches().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never serve or persist cached responses for API endpoints
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Network-first for HTML documents, cache fallback for offline resilience
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached ?? (await caches.match("/")) ?? Response.error();
        }),
  );
    return;
  }

  // Stale-while-revalidate for static Next.js chunks, CSS, fonts, manifest & icons
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached ?? Response.error());

      return cached ?? networkFetch;
    }),
  );
});
