// No app.ibjardins.com.br não há service worker. Se o do site chegou a ser
// instalado aqui (antes do app existir neste endereço), este o substitui,
// limpa o cache e se desliga, para o celular sempre abrir o app atualizado.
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
