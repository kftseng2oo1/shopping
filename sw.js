// 沒有網路時（例如賣場地下室）也能打開清單
var C='shoplist-v1';
self.addEventListener('install',function(e){self.skipWaiting();e.waitUntil(caches.open(C).then(function(c){return c.add('./');}));});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',function(e){
  if(e.request.mode!=='navigate')return;
  e.respondWith(fetch(e.request).then(function(r){
    if(r.ok){var k=r.clone();e.waitUntil(caches.open(C).then(function(c){return c.put('./',k);}));}
    return r;
  }).catch(function(){return caches.open(C).then(function(c){return c.match('./');});}));
});
