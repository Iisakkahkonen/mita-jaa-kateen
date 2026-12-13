// Registers the service worker so the site keeps working offline once loaded.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // Offline support is a convenience; the site works without it.
  });
}
