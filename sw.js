// No offline cache of business data, Firebase traffic or credentials.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url),scope=new URL(self.registration.scope);
 if(req.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const rel=u.pathname.slice(scope.pathname.length);
 if(req.mode==='navigate'){
   event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>VELARA</title><body style="font:18px system-ui;padding:24px"><h1>VELARA</h1><p>Нет подключения к интернету. Данные не изменены.</p><button onclick="location.reload()">Повторить</button></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8'},status:503})));
   return;
 }
 if(/^(src\/[^/]+\.(js|css)|manifest\.webmanifest)$/.test(rel))event.respondWith(fetch(req,{cache:'no-store'}));
});

self.addEventListener('notificationclick',event=>{if(!event.notification.data?.velara)return;event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{const scope=self.registration.scope;const client=clients.find(c=>c.url.startsWith(scope));if(client){await client.focus();client.postMessage({type:'VELARA_NOTIFICATIONS'});}else await self.clients.openWindow(scope+'?notifications=1');}));});

async function pushState(key,value){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('velara-web-push-state',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('state',value===undefined?'readonly':'readwrite'),r=value===undefined?tx.objectStore('state').get(key):tx.objectStore('state').put(value,key);let result;r.onsuccess=()=>result=r.result;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error)})}finally{db.close()}
}
self.addEventListener('push',event=>{event.waitUntil((async()=>{
 const log=async status=>{try{await pushState('diagnostic',{at:Date.now(),status})}catch{}};
 await log('PUSH получен браузером');
 try{
  const data=event.data?.json()?.data,owner=await pushState('owner');
  if(!data||!data.event){await log('Нет ожидаемых полей PUSH');return}
  if(!owner||data.uid!==owner.uid){await log('Нет регистрации текущего аккаунта');return}
  if(owner.prefs?.[data.kind]===false){await log('Категория выключена');return}
  await self.registration.showNotification('VELARA',{body:'Новое рабочее уведомление',tag:'velara-'+data.event,icon:new URL('assets/icon.png',self.registration.scope).href,data:{velara:true}});
  await log('Системное уведомление передано браузеру');
  try{const last=await pushState('badge');const ids=last?.uid===owner.uid?(last.events||[]):[];if(!ids.includes(data.event)){const count=(last?.uid===owner.uid?Number(last.count)||0:0)+1;await pushState('badge',{uid:owner.uid,count,events:[...ids,data.event].slice(-100)});await self.navigator.setAppBadge?.(count)}}catch{}
 }catch(e){await log('Ошибка обработки PUSH: '+String(e?.name||'Error'))}
 })())});
