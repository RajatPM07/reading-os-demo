/* global self, fetch, Response */
// Keep all account data, API requests and assets outside service worker storage.
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.mode !== 'navigate' || request.method !== 'GET' ||
      (request.url !== self.registration.scope && !request.url.startsWith(self.registration.scope + '#/'))) return

  event.respondWith(fetch(request).catch(() =>
    new Response('Reading OS is offline. Reconnect and refresh to continue.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    })
  ))
})
