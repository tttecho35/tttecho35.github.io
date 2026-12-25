const cache = "ttt35-v19";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll(
          [
            "./",
            "./style.css",
            "./app.js",
            "./guide.js",
            "./photo-store.js",
            "./location.js",
            "./sound.js",
            "./foley.wav",
            "./viewfinder.js",
            "./releases.js",
            "./engine.js",
            "./print.js",
            "./SmileySans.woff2",
            "./Allura-Regular.woff2",
            "./MaShanZheng-Regular.woff2",
            "./films.js",
            "./icon.png",
            "./rolls.jpg",
            "./sample.png",
            "./qrcode.js",
            "./app.webmanifest",
          ].map((path) => new Request(path, { cache: "reload" })),
        ),
      )
      .then(() => self.skipWaiting()),
  );
self.onactivate = (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("ttt35-") && k !== cache)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => clients.claim()),
  );
self.onfetch = (e) => {
  if (
    e.request.method === "GET" &&
    new URL(e.request.url).origin === location.origin
  )
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
};
