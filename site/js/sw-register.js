// Registers the service worker so the site keeps working offline once loaded.
// The worker lives at the site root, so every language folder (sv/, en/) is in its scope.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname }).catch(() => {
    // Offline support is a convenience; the site works without it.
  });
}
