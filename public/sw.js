// 通知の受信専用の Service Worker（ページのキャッシュは行わない）。

self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification("Stoic Diary", {
      body: data.body ?? "",
      icon: "/icons/icon-192.png",
    }),
  );
});

// 通知をタップしたら、開いているアプリを前面に出す（無ければ Home を開く）。
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const client = clients[0];
      return client ? client.focus() : self.clients.openWindow("/");
    }),
  );
});
