const version = 'delivery-tracker-cache-v1';
const shell = ['./','./index.html','./style.css','./app.mjs','./model.mjs','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(shell))));
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('delivery-tracker-cache-') && key!==version).map(key=>caches.delete(key)))).then(()=>self.clients.claim())
));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET' || !event.request.url.startsWith(self.registration.scope)) return;
  if(event.request.mode==='navigate'){
    event.respondWith(fetch(event.request).catch(()=>caches.open(version).then(cache=>cache.match('./index.html'))));
    return;
  }
  event.respondWith(caches.open(version).then(cache=>cache.match(event.request)).then(response=>response??fetch(event.request)));
});
