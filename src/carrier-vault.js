// Device-local encrypted credential storage. Never sync with Firebase.
const DB='velara-carrier-vault-v1', STORE='connections';
async function access(mode,fn){
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Хранилище недоступно'));});
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode);let value;tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error||Error('Хранилище недоступно'));tx.onerror=()=>reject(tx.error);const req=fn(tx.objectStore(STORE));req.onsuccess=()=>{value=req.result};});}finally{db.close()}
}
export async function rememberCarrier(uid,config){
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const iv=crypto.getRandomValues(new Uint8Array(12)), aad=new TextEncoder().encode('velara:'+uid);
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,new TextEncoder().encode(JSON.stringify(config)));
 await access('readwrite',s=>s.put({key,iv,data},uid));
}
export async function readCarrier(uid){
 const row=await access('readonly',s=>s.get(uid));if(!row)return null;
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:new TextEncoder().encode('velara:'+uid)},row.key,row.data);
 return JSON.parse(new TextDecoder().decode(data));
}
export async function forgetCarrier(uid){if(uid)await access('readwrite',s=>s.delete(uid));}
