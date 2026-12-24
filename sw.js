// Garde les fichiers du site pour l'ouvrir sans réseau. Jamais les données : elles sont dans synchro.js.
const CACHE = 'seance-2'
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'calculs.js', 'synchro.js', 'dessins.js', 'config.js', 'manifest.webmanifest', 'icone-180.png']

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(noms => Promise.all(noms.filter(n => n.startsWith('seance-') && n != CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())))

/** Le réseau d'abord, pour avoir la dernière version ; la copie s'il tarde plus de 3 secondes, comme en sous-sol. */
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), base = new URL('./', self.location).pathname
  const nom = url.pathname.slice(base.length)
  if (e.request.method != 'GET' || url.origin != self.location.origin || !(nom == '' || FICHIERS.includes(nom))) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), cle = nom || './'
    const reseau = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(cle, r.clone()); return r })
    e.waitUntil(reseau.catch(() => {}))
    const attente = new Promise((_, non) => setTimeout(non, 3000))
    try {
      const r = await Promise.race([reseau, attente])
      if (r.ok) return r
    } catch {}
    return await cache.match(cle) ?? reseau
  })())
})
