import {recordLineChanges} from './line-changes.js';
import {dateValid,containerValid} from './models.js';
import {cleanBill,cleanContainer,billValid,isoDate,lineForBill} from './tracking-import.js';
import {trkPort} from './tracking-parsers.js';
export const carrierSites={'Sinokor':'https://ebiz.sinokor.co.kr/Tracking','Heung-A':'https://ebiz.heungaline.com/Tracking'};
import {rememberCarrier,readCarrier,forgetCarrier} from './carrier-vault.js';
let config=null, owner='', epoch=0, restored=false, remembered=false;
export function setCarrierOwner(uid){uid=uid||'';if(uid!==owner){owner=uid;config=null;restored=false;remembered=false;epoch++;}}
export async function restoreConnection(uid){
 if(!uid||owner!==uid||restored)return;
 const e=epoch;try{const saved=await readCarrier(uid);if(e!==epoch||uid!==owner||config)return;if(saved){setConnection(saved.url,saved.token);remembered=true;}restored=true;}catch{if(e===epoch)restored=true;}
}
export async function saveConnection(url,token,remember){
 if(!owner)throw Error('Сначала войдите в аккаунт');
 const uid=owner;setConnection(url,token);restored=true;const e=++epoch, saved={...config};
 try{if(remember)await rememberCarrier(uid,saved);else await forgetCarrier(uid);
 if(e!==epoch||uid!==owner){if(uid!==owner)await forgetCarrier(uid);return false;}remembered=remember;return true;
 }catch{if(e===epoch)remembered=false;return false;}
}
export async function disconnectCarrier(){const uid=owner;clearConnection();await forgetCarrier(uid);}
export async function signOutCarrier(){const uid=owner;setCarrierOwner('');await forgetCarrier(uid);}
const str=v=>typeof v==='string'?v.trim():'';
export const getConnection=()=>config?{url:config.url,remembered}:null;
export function setConnection(url,token){
 const u=new URL(url.trim());
 if(u.protocol!=='https:'||u.hostname!=='script.google.com'||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u.pathname)||u.username||u.password||u.search||u.hash)throw Error('Укажите HTTPS-адрес Google Apps Script /exec без параметров');
 if(!token.trim())throw Error('Укажите токен существующего сервиса');
 config={url:u.href,token:token.trim()};
}
export function clearConnection(){config=null;remembered=false;restored=true;epoch++;}
export function shippingLine(bill){const prefix=cleanBill(bill).slice(0,4);return prefix==='SNKO'?'Sinokor':prefix==='HASL'?'Heung-A':'';}
function responseProblem(payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return 'Ответ сервиса: JSON не является объектом.';
 const msg=[payload.error,payload.message,payload.code,payload.status].filter(v=>typeof v==='string').join(' ');
 if(payload.ok!==true){
  if(/token|unauthori[sz]ed|forbidden|invalid key|access denied|неверн.{0,15}(токен|парол)|доступ запрещ|авторизац/i.test(msg))return 'Ответ сервиса: отказ в авторизации. Проверьте токен именно этого скрипта.';
  if(/action|unknown method|missing parameter|unsupported|параметр|неизвестн.{0,15}(команд|действ)/i.test(msg))return 'Ответ сервиса: другой протокол запроса (action или параметры). Нужен исходник doGet(e).';
  if(/quota|too many|limit|квот|лимит/i.test(msg))return 'Ответ сервиса: ограничение квоты или частоты запросов.';
  if(payload.ok===false)return 'Ответ сервиса: ok=false. Сервер отклонил запрос; нужен исходник doGet(e).';
  if(!Object.prototype.hasOwnProperty.call(payload,'ok'))return 'Ответ сервиса: отсутствует поле ok. Возможно, подключён другой скрипт.';
  return 'Ответ сервиса: поле ok имеет неожиданный тип. Нужен исходник doGet(e).';
 }
 if(!Array.isArray(payload.items))return 'Ответ сервиса: ok=true, но отсутствует массив items. Нужен исходник doGet(e).';
 return '';
}
export async function queryLines(bills,onProgress=()=>{}){
 if(!config)throw Error('Сначала настройте подключение');
 const connection=config,requestEpoch=epoch;
 const unique=[...new Set(bills.map(cleanBill))].filter(b=>billValid(b)&&shippingLine(b)),result=new Map(),errors=[];
 if(!unique.length)throw Error('Нет номеров B/L Sinokor (SNKO) или Heung-A (HASL)');
 for(let i=0;i<unique.length;i+=8){const batch=unique.slice(i,i+8);onProgress(Math.min(i+8,unique.length),unique.length);
  try{if(requestEpoch!==epoch)throw Error('Подключение изменилось');const url=new URL(connection.url);url.searchParams.set('token',connection.token);url.searchParams.set('bills',batch.join(','));
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),65000);
   let payload;try{const res=await fetch(url,{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});if(!res.ok)throw Error('HTTP '+res.status);try{payload=await res.json();}catch{throw Error('Ответ сервиса: не JSON (возможно, страница входа Google или ошибка развёртывания).');}}finally{clearTimeout(timer)}
   const problem=responseProblem(payload);if(problem)throw Error(problem);
   for(const item of payload.items){const b=cleanBill(item?.bill);if(batch.includes(b)&&!result.has(b))result.set(b,item);}
  }catch(e){errors.push(batch.join(', ')+': '+(e.name==='AbortError'?'тайм-аут':e.message==='Failed to fetch'?'сеть/CORS':/^(HTTP \d+|Ответ сервиса:)/.test(e.message)?e.message:'ошибка запроса или формата ответа'));}
 }
 if(requestEpoch!==epoch)throw Error('Подключение изменилось. Повторите запрос.');
 return {result,errors};
}
function asDate(v){v=str(v);return isoDate(v)||(/^\d{4}-\d{2}-\d{2}[T ]/.test(v)&&dateValid(v.slice(0,10))?v.slice(0,10):'');}
function ownership(v){v=str(v).toUpperCase();return ['COC','SOC'].includes(v)?v:'';}
function release(v){if(v===true)return 'Есть';if(v===false)return 'Нет';v=str(v).toUpperCase();if(['ЕСТЬ','YES','Y','RELEASED','TELEX RELEASE','SURRENDERED','EXPRESS RELEASE'].includes(v))return 'Есть';if(['НЕТ','NO','N','NOT RELEASED','UNRELEASED'].includes(v))return 'Нет';if(['ОРИГИНАЛ','ORIGINAL','ORIGINAL B/L'].includes(v))return 'Оригинал';return '';}
function portState(v){v=str(v).toUpperCase();return ['РЕЙД','AT ANCHOR','ANCHORAGE'].includes(v)?'Рейд':['ПРИЧАЛ','AT BERTH','BERTHED'].includes(v)?'Причал':'';}
function type(v){v=str(v).toUpperCase().replace(/\s/g,'');return ({'20GP':'20DC','40GP':'40DC','40HQ':'40HC'})[v]||(/^(20|40|45)(DC|HC|RF|RH|OT|FR|TK)$/.test(v)?v:'');}
function validContainers(it){const out=new Map();for(const c of Array.isArray(it.containers)?it.containers:[]){const no=cleanContainer(c?.no);if(containerValid(no)&&!out.has(no))out.set(no,c);}return out;}
export function lineUpdate(row,item,now=Date.now()){
 const bill=cleanBill(row.bill),expected=shippingLine(bill);
 if(!expected||cleanBill(item?.bill)!==bill||item?.found!==true)return {patch:null,note:'Нет подтверждённого ответа линии'};
 const declared=str(item.line);if(declared&&declared.toLowerCase().replace(/[\s-]/g,'')!==expected.toLowerCase().replace(/[\s-]/g,''))return {patch:null,note:'Ответ другой линии: '+declared};
 const containers=validContainers(item),own=cleanContainer(row.container),c=containers.get(own);
 if(own&&containers.size&&!c)return {patch:null,note:'Контейнер не найден в данном B/L'};
 const patch={carrier:expected,lineCheckedAt:now,lineSource:carrierSites[expected]},fields={vessel:str(item.vessel),voyage:str(item.voyage),destination:str(item.port)?trkPort(item.port):'',eta:asDate(item.eta),etd:asDate(item.etd),ata:asDate(item.ata),atd:asDate(item.atd),portState:portState(item.portState||item.state),release:release(item.release)};
 for(const [k,v] of Object.entries(fields))if(v)patch[k]=v;
 const ownType=ownership(c?.coc)||(own&&containers.size===1&&c?ownership(item.cocAll):!own&&!containers.size?ownership(item.cocAll):'');
 if(ownType)patch.ownership=ownType;
 const t=type(c?.type);if(t&&!row.containerType)patch.containerType=t;
 const note=t&&row.containerType&&type(row.containerType)!==t?'Тип контейнера отличается: '+t:str(item.note);
 return {patch,note};
}
export function linePlan(rows,results,now=Date.now(),all=rows){
 const ops=[],notes=[],known=new Set(all.filter(r=>!r.archived&&r.container).map(r=>cleanBill(r.bill)+'|'+cleanContainer(r.container)));
 for(const r of rows){const bill=cleanBill(r.bill),it=results.get(bill);if(!it){notes.push(bill+': нет ответа');continue;}
  const own=cleanContainer(r.container),cs=validContainers(it),next=lineUpdate(r,it,now);if(!next.patch){notes.push(bill+': '+next.note);continue;}
  if(next.note)notes.push(bill+': '+next.note);
  if(!own&&cs.size){const fresh=[...cs.keys()].filter(c=>!known.has(bill+'|'+c));if(fresh.length){
    for(const [i,no] of fresh.entries()){const base=i===0?{...r,container:no}:{bill,container:no,status:r.status||'Бронирование'};const upd=lineUpdate(base,it,now);if(upd.patch){ops.push({row:recordLineChanges(i===0?r:{},{...base,...upd.patch},now),expected:i===0?r.revision:undefined});known.add(bill+'|'+no);}}
   }else{notes.push(bill+': контейнеры уже есть; пустая строка сохранена');}
  }else ops.push({row:recordLineChanges(r,{...r,...next.patch},now),expected:r.revision});
 }
 return {ops,notes};
}
