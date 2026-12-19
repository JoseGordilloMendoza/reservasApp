// What the phone does with a notice (D139). The service worker that keeps the app loads this file too.

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data ? event.data.json() : {};
  } catch {
    // Not ours or damaged: the browser still needs something to show.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || "MiReserva", {
      body: notice.body || "Tienes una novedad.",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      lang: "es",
      // A later notice about the same booking takes the place of the earlier one, and sounds again.
      tag: notice.tag || "mireserva",
      renotify: true,
      data: { url: notice.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only a page of this site can be opened, whatever the notice says.
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        try {
          await client.focus();
          await client.navigate(url);
          return;
        } catch {
          // A window this worker does not control cannot be moved; try the next, or open a new one.
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
