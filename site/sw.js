// Service worker: network first, cache as fallback, same-origin only.
// Keeps the site usable offline after one visit, and never touches other hosts.
// The pages of every language are cached on install, so switching language works offline too.
const CACHE = 'mjk-v2';
const PRECACHE = [
  './', 'menetelma.html', 'muutokset.html', 'tietosuoja.html',
  'sv/', 'sv/metod.html', 'sv/andringar.html', 'sv/dataskydd.html',
  'en/', 'en/methodology.html', 'en/changelog.html', 'en/privacy.html',
  'css/style.css', 'favicon.svg',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // Best effort: a page that fails to download is simply cached on first visit instead.
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(PRECACHE.map((path) => cache.add(path).catch(() => {})))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })),
  );
});
