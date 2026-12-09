// Cache do app para abrir mesmo sem internet. A versão muda junto com ?v= nos arquivos.
const VERSAO = 'farol-2026120903';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'img/logo.png',
  'css/estilo.css', 'js/config.js', 'js/marca.js', 'js/modelos.js', 'js/api.js', 'js/legenda.js', 'js/app.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // dados do Supabase nunca são guardados
  if (u.hostname.endsWith('.supabase.co') || e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then((r) => {
      const copia = r.clone();
      caches.open(VERSAO).then((c) => c.put(e.request, copia)).catch(() => {});
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
