const A='app-1797261209',F=['./','app.js','estilo.css','icone.svg','manifest.webmanifest','livros/conf.json','livros/indice.bin'];
self.addEventListener('install',e=>e.waitUntil(caches.open(A).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k!==A&&k!=='livros')await caches.delete(k);await clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/api/'))return;
 const livro=/livros\/\w+-\w+\.bin$/.test(u.pathname);
 e.respondWith((async()=>{const c=await caches.open(livro?'livros':A);if(livro){const g=await c.match(e.request);if(g)return g}
  try{const r=await fetch(e.request,livro?{}:{signal:AbortSignal.timeout(5000)});if(r.ok)c.put(e.request,r.clone());return r}catch(x){const g=await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('./'));if(g)return g;throw x}})())});
