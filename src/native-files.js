import {appleMobile} from './platform.js';
// Only the Android client exposes the origin-scoped text export bridge.
const bridge=()=>/VelaraAndroid\//.test(navigator.userAgent)&&window.VelaraNative&&typeof window.VelaraNative.postMessage==='function'?window.VelaraNative:null;
export function saveText(name,mime,text){
 const native=bridge();
 if(native){native.postMessage(JSON.stringify({action:'save',name,mime,text}));return;}
 const blob=new Blob([text],{type:mime+';charset=utf-8'});const download=()=>{const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};
 if(appleMobile()&&navigator.share&&typeof File==='function'){const file=new File([blob],name,{type:blob.type});try{if(navigator.canShare?.({files:[file]})){navigator.share({files:[file],title:name}).catch(e=>{if(e.name!=='AbortError')download()});return;}}catch{}}
 download();
}
export async function copyText(text){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return;}catch(e){if(!bridge())throw e;}}
 const native=bridge();if(!native)throw Error('Буфер обмена недоступен');
 await new Promise((resolve,reject)=>{
 const id=String(Date.now())+'-'+Math.random().toString(36).slice(2);
 const timer=setTimeout(()=>{native.removeEventListener('message',receive);reject(Error('Нет ответа Android'));},3000);
 function receive(event){let msg;try{msg=JSON.parse(event.data);}catch{return;}if(msg.id!==id)return;clearTimeout(timer);native.removeEventListener('message',receive);msg.ok?resolve():reject(Error(msg.error||'Не удалось скопировать'));}
 native.addEventListener('message',receive);
 native.postMessage(JSON.stringify({action:'copy',id,text}));
 });
}
