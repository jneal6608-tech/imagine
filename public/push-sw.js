// Push handling for the Imagine service worker (loaded by the generated sw.js).
self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {}
  event.waitUntil(
    self.registration.showNotification(data.title || 'Imagine', {
      body: data.body || "Today's pair is waiting.",
      tag: data.tag || 'imagine',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: './?open=pair' },
    }),
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        list[i].postMessage({ type: 'open-pair' });
        if ('focus' in list[i]) return list[i].focus();
      }
      return self.clients.openWindow('./?open=pair');
    }),
  );
});
