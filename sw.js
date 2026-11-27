// Service worker : l'app fonctionne hors ligne. Il ne met en cache que le code de l'app, jamais tes données.
const VERSION = 'dossier-sante-v13';
const COQUILLE = [
  './', 'index.html', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/labo.js', 'js/db.js', 'js/outils.js', 'js/schemas.js', 'js/sauvegarde.js', 'js/ocr.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  // module de lecture d'ordonnance, mis en cache dès l'installation pour fonctionner sans le site
  'vendor/tesseract/tesseract.min.js', 'vendor/tesseract/worker.min.js',
  'vendor/tesseract/core/tesseract-core-lstm.wasm.js', 'vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js',
  'vendor/tesseract/core/tesseract-core-relaxedsimd-lstm.wasm.js', 'lang/fra.traineddata.gz',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js'
];

self.addEventListener('install', e => {
  // cache: 'reload' : on prend les fichiers sur le serveur, jamais dans le cache HTTP du navigateur (sinon une ancienne version peut revenir)
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(COQUILLE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(cles => Promise.all(cles.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Fichiers de la base des médicaments : toujours depuis le réseau
  if (url.pathname.includes('/data/')) return;
  // Module de lecture (lourd) : mis en cache au premier usage
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/lang/')) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const r = await c.match(e.request);
      if (r) return r;
      const rep = await fetch(e.request);
      if (rep.ok) c.put(e.request, rep.clone());
      return rep;
    }));
    return;
  }
  // Code de l'app : réseau d'abord (pour recevoir les mises à jour), cache si hors ligne
  // Si le site ne répond plus (hors ligne, ou fichiers retirés du serveur : erreur 404), on sert la copie locale.
  const copieLocale = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'));
  // cache: 'no-cache' : le navigateur revérifie auprès du serveur, pour que les mises à jour arrivent tout de suite
  const frais = e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache' }) : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(fetch(frais).then(rep => {
    if (rep.ok) { const copie = rep.clone(); caches.open(VERSION).then(c => c.put(e.request, copie)); return rep; }
    return copieLocale().then(r => r || rep);
  }).catch(copieLocale));
});
