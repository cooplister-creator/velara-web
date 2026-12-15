// Optional Firebase Functions v2 backend. Deploy only after explicit owner approval.
const {initializeApp}=require('firebase-admin/app');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {getMessaging}=require('firebase-admin/messaging');
const {onDocumentWritten,onDocumentCreated}=require('firebase-functions/v2/firestore');
const {onSchedule}=require('firebase-functions/v2/scheduler');
initializeApp();
const db=getFirestore(), messaging=getMessaging(), active=['employee','admin','developer'];
const options={region:'asia-northeast1',maxInstances:2};
const date=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Vladivostok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dayPlus=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const safe=s=>String(s??'');
const event=(id,kind,title,body,at,target,section)=>({id,kind,title,body,at,target,section});
async function users(members){
 if(members){const result=[];for(const uid of [...new Set(members)].slice(0,50)){const snap=await db.collection('users').doc(uid).get();if(active.includes(snap.get('role')))result.push(uid);}return result}
 return (await db.collection('users').where('role','in',active).get()).docs.map(d=>d.id);
}
async function deliver(uid,e){
 if(e.id.length>500||e.id.includes('/'))return;
 const profile=db.collection('users').doc(uid),ref=profile.collection('notifications').doc(e.id);
 const valid=await profile.get();if(!active.includes(valid.get('role')))return;
 const {id,...payload}=e;
 try{await ref.create(payload)}catch(err){if(err.code===6||err.code==='already-exists')return;throw err}
 const devices=await profile.collection('pushDevices').get();
 const tokens=new Map();for(const d of devices.docs){const token=d.get('token');if(typeof token==='string'&&token.length<=4096&&!tokens.has(token))tokens.set(token,d.ref)}
 for(const [token,device] of tokens){try{await messaging.send({token,data:{uid,event:id,kind:e.kind},android:{priority:'high',ttl:3600000},webpush:{headers:{TTL:'3600'}}})}catch(err){if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(err.code)){const current=await device.get();if(current.get('token')===token)await device.delete()}else console.warn('Push delivery failed',err.code||'unknown')}}
}
async function fanout(e,ids){for(const uid of ids)await deliver(uid,e);}
const lineKeys=['vessel','voyage','eta','etd','ata','atd','destination','portState','release','ownership','containerType','carrier'];
exports.shipmentNotice=onDocumentWritten({...options,document:'shipments/{id}'},async ctx=>{
 const before=ctx.data.before.data(),r=ctx.data.after.data(),id=ctx.params.id;if(!before||!r||r.archived)return;
 const now=Date.now(),label=r.container||r.bill||'Перевозка',ids=await users();
 const changes=lineKeys.filter(k=>safe(before[k])!==safe(r[k])&&safe(r[k])!=='');
 if(changes.length){
 const key=r.lineChangedAt&&r.lineChangedAt!==before.lineChangedAt?'line_'+id+'_'+r.lineChangedAt:'ship_'+id+'_'+r.revision;
 const title=changes.includes('release')?'Изменение релиза':changes.includes('ata')?'Прибытие судна':changes.includes('eta')?'Изменение ETA':'Изменение перевозки';
 const labels={vessel:'Судно',voyage:'Рейс',eta:'ETA',etd:'ETD',ata:'ATA',atd:'ATD',destination:'Порт',portState:'Рейд / причал',release:'Релиз',ownership:'COC / SOC',containerType:'Тип',carrier:'Линия'};
 await fanout(event(key,'tracking',title,label+' · '+changes.map(k=>labels[k]+': '+(safe(before[k])||'—')+' → '+safe(r[k])).join(' · '),r.lineChangedAt!==before.lineChangedAt&&r.lineChangedAt?r.lineChangedAt:(r.updatedAt||now),id,'tracking'),ids);
 }
 if(before.status!==r.status)await fanout(event('status_'+id+'_'+r.revision,'tracking','Изменение статуса',label+' · '+safe(before.status)+' → '+safe(r.status),r.updatedAt||now,id,'tracking'),ids);
});
exports.rateNotice=onDocumentCreated({...options,document:'rates/{id}'},async ctx=>{const r=ctx.data.data(),id=ctx.params.id;if(r.archived)return;await fanout(event('rate_'+id+'_1','rates','Новая ставка',safe(r.contractor)+' · '+safe(r.origin)+' → '+safe(r.destination),r.updatedAt||Date.now(),id,'rates'),await users())});
exports.chatNotice=onDocumentCreated({...options,document:'rooms/{room}/messages/{message}'},async ctx=>{
 const m=ctx.data.data(),room=await db.collection('rooms').doc(ctx.params.room).get();if(!room.exists)return;
 const ids=await users((room.get('members')||[]).filter(uid=>uid!==m.senderId));
 await fanout(event('msg_'+ctx.params.room+'_'+ctx.params.message,'chat','Новое сообщение',safe(room.get('title'))||'Чат',m.createdAt||Date.now(),ctx.params.room,'chat'),ids);
});
exports.reminders=onSchedule({...options,schedule:'0 8 * * *',timeZone:'Asia/Vladivostok'},async()=>{
 const day=date(),end=dayPlus(day,3),ids=await users(),now=Date.now();
 const [ships,rates]=await Promise.all([db.collection('shipments').where('eta','<',day).get(),db.collection('rates').where('validTo','>=',day).where('validTo','<=',end).get()]);
 for(const d of ships.docs){const r=d.data();if(!r.archived&&r.status!=='Доставлен'&&r.eta&&!r.ata)await fanout(event('eta_'+d.id+'_'+r.eta,'tracking','ETA просрочен',(r.container||r.bill||'Перевозка')+' · '+r.eta,now,d.id,'tracking'),ids)}
 for(const d of rates.docs){const r=d.data();if(!r.archived&&r.validTo)await fanout(event('expiry_'+d.id+'_'+r.validTo,'rates','Срок ставки заканчивается',safe(r.contractor)+' · '+r.validTo,now,d.id,'rates'),ids)}
});
