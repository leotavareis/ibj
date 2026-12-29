// O site da IBJ não tem mais service worker (só o App IBJ é instalável).
// Se o antigo ficou instalado num celular, este o substitui, limpa o cache e
// se desliga, para o site sempre abrir atualizado.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) =>
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.map((n) => caches.delete(n))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: "window" }))
      .then((abas) => abas.forEach((aba) => aba.navigate(aba.url)))
  )
);
