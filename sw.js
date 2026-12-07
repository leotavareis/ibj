// Service worker do site IBJ: deixa o site instalável e abre mesmo com internet ruim.
// Ao mudar CSS/JS do site, aumente a versão para os celulares pegarem a novidade.
const VERSAO = 'ibj-v2';
const ESSENCIAIS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/js/main.js',
  '/site.webmanifest',
  '/icon-192.png',
  '/img/logo-ibj-nav.png',
  '/img/logo-cbb.png',
  '/img/hero-bg.webp'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ESSENCIAIS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Só arquivos do próprio site; API e área restrita sempre direto da rede.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin')) return;

  // Páginas: tenta a rede primeiro (conteúdo sempre novo), cai no cache se estiver offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((resp) => {
          const copia = resp.clone();
          caches.open(VERSAO).then((c) => c.put('/', copia));
          return resp;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // CSS, JS e imagens: mostra o do cache na hora e atualiza em segundo plano.
  e.respondWith(
    caches.match(req).then((emCache) => {
      const daRede = fetch(req)
        .then((resp) => {
          if (resp.ok) {
            const copia = resp.clone();
            caches.open(VERSAO).then((c) => c.put(req, copia));
          }
          return resp;
        })
        .catch(() => emCache);
      return emCache || daRede;
    })
  );
});
