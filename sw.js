/* Service Worker: macht die App offline nutzbar.
 * - App-Dateien werden vorab gespeichert.
 * - Angesehene OpenStreetMap-Kacheln werden zwischengespeichert (höchstens MAX_TILES),
 *   damit die Karte in Gebieten ohne Netz weiter angezeigt wird.
 * PDFs und die Führerliste laufen NIE über diesen Service Worker oder einen Server. */
const VERSION = 'topos-v15';
const SHELL = ['./','index.html','css/app.css','js/app.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png',
  'vendor/leaflet/leaflet.js','vendor/leaflet/leaflet.css','vendor/markercluster/leaflet.markercluster.js','vendor/markercluster/MarkerCluster.css',
  'vendor/pdfjs/pdf.min.js','vendor/pdfjs/pdf.worker.min.js','vendor/basemap/ne50m.json'];
const DEM = 'topos-dem-v1';
const TILES = 'topos-tiles-v2', MAX_TILES = 4000;  // neuer Name: verwirft früher gespeicherte, gesperrte Kacheln
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k!==VERSION && k!==TILES && k!==DEM).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
async function trim(){ const c = await caches.open(TILES), ks = await c.keys(); for(let i=0;i<ks.length-MAX_TILES;i++) await c.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if(e.request.method !== 'GET') return;
  if(/\.tile\.openstreetmap\.org$/.test(u.hostname)){
    e.respondWith(caches.open(TILES).then(async c => { const hit = await c.match(e.request); if(hit) return hit;
      try { const r = await fetch(e.request); if(r.ok || r.type==='opaque'){ c.put(e.request, r.clone()); trim(); } return r; } catch(err){ return Response.error(); } }));
    return;
  }
  if(u.hostname==='s3.amazonaws.com' && u.pathname.startsWith('/elevation-tiles-prod/')){   // Höhenmodell: einmal laden, dann offline
    e.respondWith(caches.open(DEM).then(async c => { const hit = await c.match(e.request); if(hit) return hit;
      const r = await fetch(e.request); if(r.ok) c.put(e.request, r.clone()); return r; }).catch(() => Response.error()));
    return;
  }
  if(u.origin === location.origin){
    e.respondWith(fetch(e.request).then(r => { if(r.ok){ const cp = r.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); } return r; })
      .catch(() => caches.match(e.request, {ignoreSearch:true}).then(r => r || caches.match('index.html'))));
  }
});
