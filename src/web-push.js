import {pushAvailability,appleMobile,standalone,setIconBadge} from './platform.js';
// The VAPID public key is not a server secret. FCM sends only generic data.
const DB='velara-web-push-state';
async function state(mode,fn){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('state',mode);let result;const req=fn(tx.objectStore('state'));req.onsuccess=()=>result=req.result;tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});}finally{db.close()}
}
let messaging=null;
const device=()=>{let id=localStorage.getItem('velara.webPushDevice');if(!id){id=crypto.randomUUID();localStorage.setItem('velara.webPushDevice',id)}return id;};
export async function enableWebPush(store,vapid,prefs){
 const uid=store.user?.uid;if(!uid||store.demo)throw Error('Нужен аккаунт Firebase');
 if(!/^[A-Za-z0-9_-]{80,120}$/.test(vapid.trim()))throw Error('Укажите публичный VAPID-ключ Firebase');
 const reason=pushAvailability();if(reason)throw Error(reason);
 // Request permission before any network await, within the user's click gesture.
 if(await Notification.requestPermission()!=='granted')throw Error('Разрешение на уведомления не предоставлено. Проверьте настройки уведомлений устройства.');
 const base='https://www.gstatic.com/firebasejs/11.1.0/';
 const [A,M]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-messaging.js')]);
 if(!await M.isSupported())throw Error('Браузер не поддерживает FCM');
 messaging=M.getMessaging(A.getApp());
 const reg=await navigator.serviceWorker.ready;
 const token=await M.getToken(messaging,{vapidKey:vapid.trim(),serviceWorkerRegistration:reg});
 if(!token||store.user?.uid!==uid)throw Error('Аккаунт изменился');
 await store.writePushDevice(device(),token);
 if(store.user?.uid!==uid)throw Error('Аккаунт изменился');
 await state('readwrite',s=>s.put({uid,prefs},'owner'));
 return true;
}
export async function updatePushPrefs(uid,prefs){try{const old=await state('readonly',s=>s.get('owner'));if(old?.uid===uid)await state('readwrite',s=>s.put({uid,prefs},'owner'))}catch{}}
export async function clearWebPushOwner(){try{await state('readwrite',s=>s.delete('owner'));await state('readwrite',s=>s.delete('badge'))}catch{}setIconBadge(0);}
export async function disableWebPush(store){
 await clearWebPushOwner();
 try{if(store?.user&&!store.demo)await store.deletePushDevice(device())}finally{
 try{const base='https://www.gstatic.com/firebasejs/11.1.0/',[A,M]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-messaging.js')]);if(await M.isSupported())await M.deleteToken(messaging||M.getMessaging(A.getApp()));}catch{}
 }
}

export async function pushDiagnostics(){
 const [owner,diagnostic]=await Promise.all([state('readonly',s=>s.get('owner')),state('readonly',s=>s.get('diagnostic'))]);
 return (appleMobile()?'iPhone/iPad: '+(standalone()?'с главного экрана':'в браузере')+'; ':'')+'Разрешение: '+(globalThis.Notification?.permission||'нет поддержки')+'; регистрация: '+(owner?'есть':'нет')+'; '+(diagnostic?new Date(diagnostic.at).toLocaleString('ru')+' — '+diagnostic.status:'входящий PUSH ещё не зафиксирован');
}
export async function testDesktopNotification(){
 const reason=pushAvailability();if(reason)throw Error(reason);if(await Notification.requestPermission()!=='granted')throw Error('Устройство не разрешило уведомления');
 const reg=await navigator.serviceWorker.ready;
 await reg.showNotification('VELARA — проверка',{body:'Локальная проверка уведомлений устройства',icon:new URL('assets/icon.png',reg.scope).href,tag:'velara-local-test',data:{velara:true}});
}

export async function syncPushBadge(uid,count){setIconBadge(uid?count:0);try{const owner=await state('readonly',s=>s.get('owner'));if(owner?.uid===uid&&uid)await state('readwrite',s=>s.put({uid,count:Math.max(0,Number(count)||0),events:[]},'badge'));}catch{}}
